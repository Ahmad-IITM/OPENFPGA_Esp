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
