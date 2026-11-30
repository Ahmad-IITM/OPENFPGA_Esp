use crate::vcd::{WaveRadix, WaveSignal, WaveformData};
use serde::{Deserialize, Serialize};

/// Display/input radix for a forced signal value.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum ForceRadix {
    Bin,
    Hex,
    Dec,
    Unsigned,
}

/// Stimulus specification for forcing a signal during simulation or ILA capture.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "type")]
pub enum ForceSpec {
    Constant {
        value: String,
        radix: ForceRadix,
        start_time: Option<u64>,
        duration: Option<u64>,
    },
    Clock {
        period: u64,
        duty_pct: u8,
        initial_level: u8,
        phase_delay: u64,
        stop_time: Option<u64>,
    },
    Pulse {
        initial_level: u8,
        pulse_level: u8,
        start_time: u64,
        width: u64,
    },
    Pattern {
        values: Vec<String>,
        step_period: u64,
        repeat: bool,
    },
}

/// A single active force attached to a design port or probe signal.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct SignalForce {
    pub signal: String,
    pub width: usize,
    pub spec: ForceSpec,
}

/// Simulation / capture timing and active force configuration.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct SimulationConfig {
    pub timescale: String,
    pub default_period: u64,
    pub duration: u64,
    pub forces: Vec<SignalForce>,
}

impl Default for SimulationConfig {
    fn default() -> Self {
        Self {
            timescale: "1ns".to_string(),
            default_period: 10,
            duration: 200,
            forces: Vec::new(),
        }
    }
}

fn parse_force_value_to_bits(raw: &str, radix: ForceRadix, width: usize) -> String {
    let w = width.max(1);
    let clean = raw.trim().replace('_', "");
    let num: u64 = match radix {
        ForceRadix::Bin => u64::from_str_radix(&clean, 2).unwrap_or(0),
        ForceRadix::Hex => {
            let stripped = clean
                .strip_prefix("0x")
                .or_else(|| clean.strip_prefix("0X"))
                .unwrap_or(&clean);
            u64::from_str_radix(stripped, 16).unwrap_or(0)
        }
        ForceRadix::Dec | ForceRadix::Unsigned => clean.parse::<u64>().unwrap_or(0),
    };
    let mask = if w >= 64 { u64::MAX } else { (1u64 << w) - 1 };
    let masked = num & mask;
    if w == 1 {
        if (masked & 1) == 1 {
            "1".to_string()
        } else {
            "0".to_string()
        }
    } else {
        format!("{masked:0w$b}")
    }
}

/// Generate a deterministic [`WaveformData`] snapshot from [`SimulationConfig`] forces
/// so forced clocks, constants, pulses, and patterns render accurately across `0..=duration`.
pub fn generate_forced_stimulus_vcd(config: &SimulationConfig) -> WaveformData {
    let duration = config.duration.max(1);
    let mut signals = Vec::with_capacity(config.forces.len());

    for (idx, force) in config.forces.iter().enumerate() {
        let w = force.width.max(1);
        let mut transitions: Vec<(u64, String)> = Vec::new();

        match &force.spec {
            ForceSpec::Constant {
                value,
                radix,
                start_time,
                duration: hold_dur,
            } => {
                let encoded = parse_force_value_to_bits(value, *radix, w);
                let t0 = start_time.unwrap_or(0).min(duration);
                if t0 > 0 {
                    transitions.push((0, if w == 1 { "0".into() } else { "0".repeat(w) }));
                }
                transitions.push((t0, encoded));
                if let Some(d) = hold_dur {
                    let t_end = t0.saturating_add(*d).min(duration);
                    if t_end > t0 && t_end < duration {
                        transitions.push((t_end, if w == 1 { "0".into() } else { "0".repeat(w) }));
                    }
                }
            }
            ForceSpec::Clock {
                period,
                duty_pct,
                initial_level,
                phase_delay,
                stop_time,
            } => {
                let p = (*period).max(2);
                let duty = (*duty_pct).clamp(5, 95) as u64;
                let high_t = ((p * duty) / 100).max(1).min(p - 1);
                let low_t = p - high_t;
                let init = if (*initial_level & 1) == 1 { "1" } else { "0" };
                let opp = if init == "1" { "0" } else { "1" };
                let end_cap = stop_time.unwrap_or(duration).min(duration);

                let mut t = 0u64;
                if *phase_delay > 0 {
                    transitions.push((0, init.to_string()));
                    t = (*phase_delay).min(end_cap);
                }

                let first_half = if init == "1" { high_t } else { low_t };
                let second_half = p - first_half;

                while t <= end_cap {
                    transitions.push((t, init.to_string()));
                    let t_mid = t.saturating_add(first_half);
                    if t_mid > end_cap {
                        break;
                    }
                    transitions.push((t_mid, opp.to_string()));
                    t = t_mid.saturating_add(second_half);
                }
            }
            ForceSpec::Pulse {
                initial_level,
                pulse_level,
                start_time,
                width,
            } => {
                let init = if (*initial_level & 1) == 1 { "1" } else { "0" };
                let pulse = if (*pulse_level & 1) == 1 { "1" } else { "0" };
                let t0 = (*start_time).min(duration);
                let t1 = t0.saturating_add((*width).max(1)).min(duration);
                if t0 > 0 {
                    transitions.push((0, init.to_string()));
                }
                transitions.push((t0, pulse.to_string()));
                if t1 > t0 {
                    transitions.push((t1, init.to_string()));
                }
            }
            ForceSpec::Pattern {
                values,
                step_period,
                repeat,
            } => {
                let step = (*step_period).max(1);
                if !values.is_empty() {
                    let mut t = 0u64;
                    let mut i = 0usize;
                    while t <= duration {
                        let val_str = parse_force_value_to_bits(&values[i], ForceRadix::Hex, w);
                        transitions.push((t, val_str));
                        t = t.saturating_add(step);
                        i += 1;
                        if i >= values.len() {
                            if *repeat {
                                i = 0;
                            } else {
                                break;
                            }
                        }
                    }
                }
            }
        }

        if transitions.is_empty() {
            transitions.push((0, if w == 1 { "0".into() } else { "0".repeat(w) }));
        }

        signals.push(WaveSignal {
            id: format!("force_{idx}"),
            name: force.signal.clone(),
            width: w,
            radix: if w > 1 { WaveRadix::Hex } else { WaveRadix::Bin },
            transitions,
        });
    }

    WaveformData {
        timescale: config.timescale.clone(),
        end_time: duration,
        signals,
    }
}

fn value_at_time_u32(sig: &WaveSignal, time: u64) -> u32 {
    let mut raw = sig
        .transitions
        .first()
        .map(|(_, v)| v.as_str())
        .unwrap_or("0");
    for (t, v) in &sig.transitions {
        if *t <= time {
            raw = v.as_str();
        } else {
            break;
        }
    }
    let clean: String = raw
        .chars()
        .map(|c| match c {
            '1' => '1',
            _ => '0',
        })
        .collect();
    u32::from_str_radix(&clean, 2).unwrap_or(0)
}

#[derive(Debug, Clone, PartialEq, Eq)]
enum ExprTok {
    Ident(String),
    Num(u32),
    LParen,
    RParen,
    Not,
    And,
    Nand,
    Or,
    Nor,
    Xor,
    Xnor,
}

fn tokenize_hdl_expr(expr: &str, is_vhdl: bool) -> Vec<ExprTok> {
    let mut toks = Vec::new();
    let chars: Vec<char> = expr.chars().collect();
    let mut i = 0;
    while i < chars.len() {
        let ch = chars[i];
        if ch.is_whitespace() {
            i += 1;
            continue;
        }
        if ch == '(' {
            toks.push(ExprTok::LParen);
            i += 1;
            continue;
        }
        if ch == ')' {
            toks.push(ExprTok::RParen);
            i += 1;
            continue;
        }
        if is_vhdl && ch == '\'' && i + 2 < chars.len() && chars[i + 2] == '\'' {
            let bit = if chars[i + 1] == '1' { 1 } else { 0 };
            toks.push(ExprTok::Num(bit));
            i += 3;
            continue;
        }
        if !is_vhdl {
            if ch == '~' || ch == '!' {
                toks.push(ExprTok::Not);
                i += 1;
                continue;
            }
            if ch == '&' {
                if i + 1 < chars.len() && chars[i + 1] == '&' {
                    i += 2;
                } else {
                    i += 1;
                }
                toks.push(ExprTok::And);
                continue;
            }
            if ch == '|' {
                if i + 1 < chars.len() && chars[i + 1] == '|' {
                    i += 2;
                } else {
                    i += 1;
                }
                toks.push(ExprTok::Or);
                continue;
            }
            if ch == '^' {
                if i + 1 < chars.len() && chars[i + 1] == '~' {
                    toks.push(ExprTok::Xnor);
                    i += 2;
                } else {
                    toks.push(ExprTok::Xor);
                    i += 1;
                }
                continue;
            }
        }
        if ch.is_ascii_digit() {
            let start = i;
            while i < chars.len()
                && (chars[i].is_ascii_alphanumeric() || chars[i] == '\'' || chars[i] == '_')
            {
                i += 1;
            }
            let raw: String = chars[start..i].iter().collect();
            let val = if let Some((_, rhs)) = raw.split_once('\'') {
                let clean = rhs.replace('_', "");
                if let Some(b) = clean.strip_prefix('b').or_else(|| clean.strip_prefix('B')) {
                    u32::from_str_radix(b, 2).unwrap_or(0)
                } else if let Some(h) = clean.strip_prefix('h').or_else(|| clean.strip_prefix('H')) {
                    u32::from_str_radix(h, 16).unwrap_or(0)
                } else {
                    clean.parse::<u32>().unwrap_or(0)
                }
            } else {
                raw.parse::<u32>().unwrap_or(0)
            };
            toks.push(ExprTok::Num(val));
            continue;
        }
        if ch.is_ascii_alphabetic() || ch == '_' {
            let start = i;
            while i < chars.len() && (chars[i].is_ascii_alphanumeric() || chars[i] == '_') {
                i += 1;
            }
            let word: String = chars[start..i].iter().collect();
            match word.to_ascii_lowercase().as_str() {
                "not" if is_vhdl => toks.push(ExprTok::Not),
                "and" if is_vhdl => toks.push(ExprTok::And),
                "nand" if is_vhdl => toks.push(ExprTok::Nand),
                "or" if is_vhdl => toks.push(ExprTok::Or),
                "nor" if is_vhdl => toks.push(ExprTok::Nor),
                "xor" if is_vhdl => toks.push(ExprTok::Xor),
                "xnor" if is_vhdl => toks.push(ExprTok::Xnor),
                _ => toks.push(ExprTok::Ident(word)),
            }
            continue;
        }
        i += 1;
    }
    toks
}

struct ExprParser<'a> {
    toks: &'a [ExprTok],
    pos: usize,
    env: &'a std::collections::HashMap<String, (u32, usize)>,
}

impl<'a> ExprParser<'a> {
    fn peek(&self) -> Option<&ExprTok> {
        self.toks.get(self.pos)
    }

    fn parse_or(&mut self) -> Option<u32> {
        let mut lhs = self.parse_xor()?;
        while let Some(op) = self.peek().cloned() {
            match op {
                ExprTok::Or => {
                    self.pos += 1;
                    lhs |= self.parse_xor()?;
                }
                ExprTok::Nor => {
                    self.pos += 1;
                    lhs = !(lhs | self.parse_xor()?);
                }
                _ => break,
            }
        }
        Some(lhs)
    }

    fn parse_xor(&mut self) -> Option<u32> {
        let mut lhs = self.parse_and()?;
        while let Some(op) = self.peek().cloned() {
            match op {
                ExprTok::Xor => {
                    self.pos += 1;
                    lhs ^= self.parse_and()?;
                }
                ExprTok::Xnor => {
                    self.pos += 1;
                    lhs = !(lhs ^ self.parse_and()?);
                }
                _ => break,
            }
        }
        Some(lhs)
    }

    fn parse_and(&mut self) -> Option<u32> {
        let mut lhs = self.parse_unary()?;
        while let Some(op) = self.peek().cloned() {
            match op {
                ExprTok::And => {
                    self.pos += 1;
                    lhs &= self.parse_unary()?;
                }
                ExprTok::Nand => {
                    self.pos += 1;
                    lhs = !(lhs & self.parse_unary()?);
                }
                _ => break,
            }
        }
        Some(lhs)
    }

    fn parse_unary(&mut self) -> Option<u32> {
        if matches!(self.peek(), Some(ExprTok::Not)) {
            self.pos += 1;
            return Some(!self.parse_unary()?);
        }
        self.parse_primary()
    }

    fn parse_primary(&mut self) -> Option<u32> {
        match self.peek()?.clone() {
            ExprTok::LParen => {
                self.pos += 1;
                let v = self.parse_or()?;
                if matches!(self.peek(), Some(ExprTok::RParen)) {
                    self.pos += 1;
                }
                Some(v)
            }
            ExprTok::Num(n) => {
                self.pos += 1;
                Some(n)
            }
            ExprTok::Ident(name) => {
                self.pos += 1;
                let lower = name.to_ascii_lowercase();
                if let Some((v, _)) = self.env.get(&name).or_else(|| self.env.get(&lower)) {
                    Some(*v)
                } else {
                    Some(0)
                }
            }
            _ => None,
        }
    }
}

/// Evaluate concurrent combinational HDL assignments (`<=` in VHDL, `assign =` in Verilog)
/// over the forced input traces in `wf` so output signals (e.g. `c <= a and b;`) are
/// computed and observable even without an external simulator installed.
pub fn evaluate_hdl_outputs_for_forces(wf: &mut WaveformData, hdl_source: &str, file_ext: &str) {
    let ext = file_ext.trim_start_matches('.').to_ascii_lowercase();
    let is_vhdl = ext == "vhd" || ext == "vhdl";

    let mut assignments: Vec<(String, String)> = Vec::new();
    let stripped = if is_vhdl {
        hdl_source
            .lines()
            .map(|l| l.split("--").next().unwrap_or(""))
            .collect::<Vec<_>>()
            .join("\n")
    } else {
        hdl_source
            .lines()
            .map(|l| l.split("//").next().unwrap_or(""))
            .collect::<Vec<_>>()
            .join("\n")
    };

    for stmt in stripped.split(';') {
        let s = stmt.trim();
        if s.is_empty() {
            continue;
        }
        if is_vhdl {
            // Skip sequential/declaration lines; match `<target> <= <expr>`
            if let Some((lhs, rhs)) = s.split_once("<=") {
                let target = lhs.split_whitespace().last().unwrap_or("").trim();
                let expr = rhs.trim();
                if !target.is_empty() && !expr.is_empty() && !target.eq_ignore_ascii_case("begin") {
                    assignments.push((target.to_string(), expr.to_string()));
                }
            }
        } else if let Some(rest) = s.strip_prefix("assign").or_else(|| {
            s.find("assign ").map(|idx| &s[idx + 7..])
        }) {
            if let Some((lhs, rhs)) = rest.split_once('=') {
                let target = lhs.trim();
                let expr = rhs.trim();
                if !target.is_empty() && !expr.is_empty() {
                    assignments.push((target.to_string(), expr.to_string()));
                }
            }
        }
    }

    if assignments.is_empty() {
        return;
    }

    // Collect union of all transition timestamps
    let mut times: std::collections::BTreeSet<u64> = std::collections::BTreeSet::new();
    times.insert(0);
    for sig in &wf.signals {
        for (t, _) in &sig.transitions {
            times.insert(*t);
        }
    }

    for (out_idx, (target, expr)) in assignments.iter().enumerate() {
        if wf.signals.iter().any(|s| s.name == *target) {
            continue;
        }
        let toks = tokenize_hdl_expr(expr, is_vhdl);
        if toks.is_empty() {
            continue;
        }

        // Infer width from referenced signals (default 1)
        let width = toks
            .iter()
            .filter_map(|t| match t {
                ExprTok::Ident(n) => wf.signals.iter().find(|s| s.name == *n).map(|s| s.width),
                _ => None,
            })
            .max()
            .unwrap_or(1);

        let mut transitions: Vec<(u64, String)> = Vec::new();
        let mut last_val: Option<String> = None;

        for &t in &times {
            let mut env = std::collections::HashMap::new();
            for sig in &wf.signals {
                let v = value_at_time_u32(sig, t);
                env.insert(sig.name.clone(), (v, sig.width));
                env.insert(sig.name.to_ascii_lowercase(), (v, sig.width));
            }
            let mut parser = ExprParser {
                toks: &toks,
                pos: 0,
                env: &env,
            };
            let raw_res = parser.parse_or().unwrap_or(0);
            let mask = if width >= 32 {
                u32::MAX
            } else {
                (1u32 << width) - 1
            };
            let masked = raw_res & mask;
            let formatted = if width <= 1 {
                if (masked & 1) == 1 {
                    "1".to_string()
                } else {
                    "0".to_string()
                }
            } else {
                format!("{masked:0width$b}")
            };

            if last_val.as_ref() != Some(&formatted) {
                transitions.push((t, formatted.clone()));
                last_val = Some(formatted);
            }
        }

        wf.signals.push(WaveSignal {
            id: format!("out_{out_idx}"),
            name: target.clone(),
            width,
            radix: if width > 1 {
                WaveRadix::Hex
            } else {
                WaveRadix::Bin
            },
            transitions,
        });
    }
}

/// Evaluate concurrent combinational HDL assignments (`<=` in VHDL, `assign =` in Verilog)
/// at a single point in time for live Mock HIL / Virtual Board evaluation.
pub fn evaluate_hdl_combinational_point(
    hdl_source: &str,
    file_ext: &str,
    inputs: &std::collections::HashMap<String, u32>,
) -> std::collections::HashMap<String, u32> {
    let ext = file_ext.trim_start_matches('.').to_ascii_lowercase();
    let is_vhdl = ext == "vhd" || ext == "vhdl";

    let stripped = if is_vhdl {
        hdl_source
            .lines()
            .map(|l| l.split("--").next().unwrap_or(""))
            .collect::<Vec<_>>()
            .join("\n")
    } else {
        hdl_source
            .lines()
            .map(|l| l.split("//").next().unwrap_or(""))
            .collect::<Vec<_>>()
            .join("\n")
    };

    let mut env: std::collections::HashMap<String, (u32, usize)> = std::collections::HashMap::new();
    for (k, &v) in inputs {
        env.insert(k.clone(), (v, 1));
        env.insert(k.to_ascii_lowercase(), (v, 1));
    }

    let mut outputs = std::collections::HashMap::new();
    for stmt in stripped.split(';') {
        let s = stmt.trim();
        if s.is_empty() {
            continue;
        }
        let parsed = if is_vhdl {
            s.split_once("<=").and_then(|(lhs, rhs)| {
                let target = lhs.split_whitespace().last().unwrap_or("").trim();
                let expr = rhs.trim();
                if !target.is_empty() && !expr.is_empty() && !target.eq_ignore_ascii_case("begin") {
                    Some((target.to_string(), expr.to_string()))
                } else {
                    None
                }
            })
        } else {
            s.strip_prefix("assign")
                .or_else(|| s.find("assign ").map(|idx| &s[idx + 7..]))
                .and_then(|rest| rest.split_once('='))
                .and_then(|(lhs, rhs)| {
                    let target = lhs.trim();
                    let expr = rhs.trim();
                    if !target.is_empty() && !expr.is_empty() {
                        Some((target.to_string(), expr.to_string()))
                    } else {
                        None
                    }
                })
        };

        if let Some((target, expr)) = parsed {
            let toks = tokenize_hdl_expr(&expr, is_vhdl);
            if !toks.is_empty() {
                let mut parser = ExprParser {
                    toks: &toks,
                    pos: 0,
                    env: &env,
                };
                let val = parser.parse_or().unwrap_or(0) & 1;
                env.insert(target.clone(), (val, 1));
                env.insert(target.to_ascii_lowercase(), (val, 1));
                outputs.insert(target.to_ascii_lowercase(), val);
                outputs.insert(target, val);
            }
        }
    }

    outputs
}
