use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use thiserror::Error;

/// Display radix for a waveform signal.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum WaveRadix {
    Bin,
    Hex,
    Dec,
    Unsigned,
}

/// A single digital signal trace in [`WaveformData`].
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct WaveSignal {
    pub id: String,
    pub name: String,
    pub width: usize,
    pub radix: WaveRadix,
    /// `(timestamp, value_string)` pairs ordered by timestamp.
    pub transitions: Vec<(u64, String)>,
}

/// Parsed VCD or ILA waveform dataset.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct WaveformData {
    pub timescale: String,
    pub end_time: u64,
    pub signals: Vec<WaveSignal>,
}

/// Errors produced by `openfpga-wave`.
#[derive(Debug, Error)]
pub enum WaveError {
    #[error("VCD input is empty or contains no signal definitions")]
    EmptyVcd,

    #[error("malformed VCD syntax: {0}")]
    MalformedVcd(String),

    #[error("simulation executable not found: {0}")]
    SimulationToolMissing(String),

    #[error("simulation failed: {0}")]
    SimulationFailed(String),

    #[error("I/O error: {0}")]
    Io(#[from] std::io::Error),
}

/// Parse standard IEEE-1364 VCD text into [`WaveformData`].
pub fn parse_vcd(vcd_text: &str) -> Result<WaveformData, WaveError> {
    let mut timescale = String::from("1ns");
    let mut scope_stack: Vec<String> = Vec::new();
    let mut signals: Vec<WaveSignal> = Vec::new();
    let mut id_to_indices: HashMap<String, Vec<usize>> = HashMap::new();

    // Tokenize VCD header and body cleanly
    let tokens: Vec<&str> = vcd_text.split_whitespace().collect();
    if tokens.is_empty() {
        return Err(WaveError::EmptyVcd);
    }

    let mut i = 0;
    let mut in_defs = true;
    let mut current_time: u64 = 0;
    let mut end_time: u64 = 0;

    while i < tokens.len() {
        let tok = tokens[i];

        if in_defs {
            match tok {
                "$timescale" => {
                    i += 1;
                    let mut parts = Vec::new();
                    while i < tokens.len() && tokens[i] != "$end" {
                        parts.push(tokens[i]);
                        i += 1;
                    }
                    if !parts.is_empty() {
                        timescale = parts.join("");
                    }
                    i += 1;
                }
                "$scope" => {
                    // $scope module <name> $end
                    if i + 2 < tokens.len() {
                        scope_stack.push(tokens[i + 2].to_string());
                    }
                    while i < tokens.len() && tokens[i] != "$end" {
                        i += 1;
                    }
                    i += 1;
                }
                "$upscope" => {
                    scope_stack.pop();
                    while i < tokens.len() && tokens[i] != "$end" {
                        i += 1;
                    }
                    i += 1;
                }
                "$var" => {
                    // $var <type> <width> <id> <ref> [bit_range] $end
                    let mut fields = Vec::new();
                    i += 1;
                    while i < tokens.len() && tokens[i] != "$end" {
                        fields.push(tokens[i]);
                        i += 1;
                    }
                    i += 1;
                    if fields.len() >= 4 {
                        let width = fields[1].parse::<usize>().unwrap_or(1).max(1);
                        let id = fields[2].to_string();
                        let raw_name = fields[3];
                        let full_name = if scope_stack.is_empty() {
                            raw_name.to_string()
                        } else {
                            format!("{}.{raw_name}", scope_stack.join("."))
                        };
                        let radix = if width > 1 {
                            WaveRadix::Hex
                        } else {
                            WaveRadix::Bin
                        };
                        let idx = signals.len();
                        signals.push(WaveSignal {
                            id: id.clone(),
                            name: full_name,
                            width,
                            radix,
                            transitions: Vec::new(),
                        });
                        id_to_indices.entry(id).or_default().push(idx);
                    }
                }
                "$enddefinitions" => {
                    while i < tokens.len() && tokens[i] != "$end" {
                        i += 1;
                    }
                    i += 1;
                    in_defs = false;
                }
                _ => {
                    if tok.starts_with('$') {
                        while i < tokens.len() && tokens[i] != "$end" {
                            i += 1;
                        }
                    }
                    i += 1;
                }
            }
            continue;
        }

        // Simulation value-change section
        if tok.starts_with('$') {
            // Skip $dumpvars, $end, $comment, etc.
            if tok == "$comment" {
                while i < tokens.len() && tokens[i] != "$end" {
                    i += 1;
                }
            }
            i += 1;
            continue;
        }

        if let Some(ts_str) = tok.strip_prefix('#') {
            if let Ok(ts) = ts_str.parse::<u64>() {
                current_time = ts;
                if ts > end_time {
                    end_time = ts;
                }
            }
            i += 1;
            continue;
        }

        // Vector change: b<bits> <id> or B<bits> <id> or r<real> <id>
        if tok.starts_with('b')
            || tok.starts_with('B')
            || tok.starts_with('r')
            || tok.starts_with('R')
        {
            if i + 1 < tokens.len() {
                let val = tok[1..].to_string();
                let id = tokens[i + 1];
                if let Some(indices) = id_to_indices.get(id) {
                    for &sig_idx in indices {
                        signals[sig_idx].transitions.push((current_time, val.clone()));
                    }
                }
                i += 2;
            } else {
                i += 1;
            }
            continue;
        }

        // Scalar change: 0<id>, 1<id>, x<id>, z<id>
        let first = tok.chars().next();
        if matches!(
            first,
            Some('0' | '1' | 'x' | 'X' | 'z' | 'Z')
        ) && tok.len() >= 2
        {
            let val = tok[..1].to_ascii_lowercase();
            let id = &tok[1..];
            if let Some(indices) = id_to_indices.get(id) {
                for &sig_idx in indices {
                    signals[sig_idx].transitions.push((current_time, val.clone()));
                }
            }
        }

        i += 1;
    }

    if signals.is_empty() {
        return Err(WaveError::EmptyVcd);
    }

    Ok(WaveformData {
        timescale,
        end_time,
        signals,
    })
}
