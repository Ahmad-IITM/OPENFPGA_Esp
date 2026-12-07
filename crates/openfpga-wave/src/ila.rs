use crate::vcd::{WaveRadix, WaveSignal, WaveformData};
use openfpga_hw::DeviceTelemetryFrame;
use serde::{Deserialize, Serialize};
use std::collections::VecDeque;

/// Strict maximum number of samples supported by the in-processor CXXRTL
/// ring buffer and the VLA/HLA waveform engine.
pub const MAX_ILA_SAMPLES: usize = 1024;

/// Capture mode for [`IlaConfig`].
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
pub enum IlaCaptureMode {
    #[default]
    Basic,
    Immediate,
}

/// Trigger condition evaluated by the Integrated Logic Analyzer (ILA).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub enum IlaTriggerCondition {
    RisingEdge,
    FallingEdge,
    AnyEdge,
    Equals(u32),
    NotEquals(u32),
    GreaterOrEqual(u32),
    LessOrEqual(u32),
    MaskMatch { mask: u32, value: u32 },
}

/// Configuration for arming the live ILA hardware capture buffer.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct IlaConfig {
    pub probe_signals: Vec<String>,
    pub trigger_signal: String,
    pub condition: IlaTriggerCondition,
    pub sample_depth: usize,
    pub pre_trigger_samples: usize,
    #[serde(default)]
    pub capture_mode: IlaCaptureMode,
}

impl IlaConfig {
    /// Return `sample_depth` clamped to `1..=MAX_ILA_SAMPLES` (`1..=1024`).
    pub fn clamped_depth(&self) -> usize {
        self.sample_depth.clamp(1, MAX_ILA_SAMPLES)
    }

    /// Return `pre_trigger_samples` clamped to `0..(clamped_depth() - 1)` (`0..=1023` at max depth).
    pub fn clamped_trigger_index(&self) -> usize {
        self.pre_trigger_samples
            .min(self.clamped_depth().saturating_sub(1))
    }
}

/// Current state of the ILA capture engine.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum IlaStatus {
    Idle,
    Armed,
    Triggered,
}

/// Live Virtual Logic Analyzer / Virtual I/O (VLA / VIO) state.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct VlaControlState {
    pub forced_inputs_mask: u16,
    pub clock_control: u8,
    pub target_hz: u32,
    pub probe_outputs_mask: u16,
    pub probe_physical_inputs_mask: u16,
}

/// Ring-buffer ILA capture engine that ingests live [`DeviceTelemetryFrame`]
/// samples and emits a [`WaveformData`] snapshot once triggered and full.
#[derive(Debug, Clone, Default)]
pub struct IlaCaptureBuffer {
    config: Option<IlaConfig>,
    status: IlaStatusDefault,
    pre_buffer: VecDeque<DeviceTelemetryFrame>,
    captured: Vec<DeviceTelemetryFrame>,
    triggered: bool,
    trigger_index: Option<usize>,
    prev_trigger_val: Option<u32>,
    last_waveform: Option<WaveformData>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum IlaStatusDefault {
    Idle,
    Armed,
    Triggered,
}

impl Default for IlaStatusDefault {
    fn default() -> Self {
        Self::Idle
    }
}

impl IlaCaptureBuffer {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn status(&self) -> IlaStatus {
        match self.status {
            IlaStatusDefault::Idle => IlaStatus::Idle,
            IlaStatusDefault::Armed => IlaStatus::Armed,
            IlaStatusDefault::Triggered => IlaStatus::Triggered,
        }
    }

    /// Arm the ILA trigger with `config`, clearing any prior capture and clamping
    /// `sample_depth` to `1..=MAX_ILA_SAMPLES` and `pre_trigger_samples` to `0..(depth - 1)`.
    pub fn arm(&mut self, mut config: IlaConfig) {
        let clamped_depth = config.clamped_depth();
        config.sample_depth = clamped_depth;
        config.pre_trigger_samples = config.pre_trigger_samples.min(clamped_depth.saturating_sub(1));
        self.pre_buffer.clear();
        self.captured.clear();
        self.triggered = false;
        self.trigger_index = None;
        self.prev_trigger_val = None;
        self.last_waveform = None;
        self.config = Some(config);
        self.status = IlaStatusDefault::Armed;
    }

    /// Return the 0-based trigger sample index within the captured buffer (`0..1023`), if triggered.
    pub fn trigger_index(&self) -> Option<usize> {
        self.trigger_index
    }

    /// Return the completed ILA capture as [`WaveformData`], if triggered and full.
    pub fn take_waveform(&self) -> Option<WaveformData> {
        self.last_waveform.clone()
    }

    /// Ingest a live telemetry frame. Returns `true` on the exact sample that
    /// completes the post-trigger capture.
    pub fn push_sample(&mut self, frame: &DeviceTelemetryFrame) -> bool {
        let Some(cfg) = self.config.clone() else {
            return false;
        };
        if self.status != IlaStatusDefault::Armed {
            return false;
        }

        let depth = cfg.clamped_depth();
        let pre_cap = cfg.clamped_trigger_index();
        let cur_val = extract_signal_value(frame, &cfg.trigger_signal);

        if !self.triggered {
            let fire = if cfg.capture_mode == IlaCaptureMode::Immediate {
                true
            } else {
                match (&cfg.condition, self.prev_trigger_val) {
                    (IlaTriggerCondition::RisingEdge, Some(prev)) => prev == 0 && cur_val != 0,
                    (IlaTriggerCondition::FallingEdge, Some(prev)) => prev != 0 && cur_val == 0,
                    (IlaTriggerCondition::AnyEdge, Some(prev)) => prev != cur_val,
                    (IlaTriggerCondition::Equals(target), _) => cur_val == *target,
                    (IlaTriggerCondition::NotEquals(target), _) => cur_val != *target,
                    (IlaTriggerCondition::GreaterOrEqual(target), _) => cur_val >= *target,
                    (IlaTriggerCondition::LessOrEqual(target), _) => cur_val <= *target,
                    (IlaTriggerCondition::MaskMatch { mask, value }, _) => {
                        (cur_val & *mask) == *value
                    }
                    _ => false,
                }
            };
            self.prev_trigger_val = Some(cur_val);

            if fire {
                self.triggered = true;
                self.trigger_index = Some(self.pre_buffer.len());
                self.captured.extend(self.pre_buffer.drain(..));
                self.captured.push(*frame);
            } else {
                if pre_cap > 0 {
                    if self.pre_buffer.len() >= pre_cap {
                        self.pre_buffer.pop_front();
                    }
                    self.pre_buffer.push_back(*frame);
                }
                return false;
            }
        } else {
            self.captured.push(*frame);
        }

        if self.captured.len() >= depth {
            self.last_waveform = Some(frames_to_waveform(&cfg.probe_signals, &self.captured));
            self.status = IlaStatusDefault::Triggered;
            return true;
        }

        false
    }
}

/// Extract a named Z7-20 / ESP32-S3 HIL probe signal from a [`DeviceTelemetryFrame`].
pub fn extract_signal_value(frame: &DeviceTelemetryFrame, signal: &str) -> u32 {
    match signal {
        "ld[0]" | "ld0" => ((frame.outputs_mask >> 3) & 1) as u32,
        "ld[1]" | "ld1" => ((frame.outputs_mask >> 4) & 1) as u32,
        "ld[2]" | "ld2" => ((frame.outputs_mask >> 5) & 1) as u32,
        "ld[3]" | "ld3" => ((frame.outputs_mask >> 6) & 1) as u32,
        "ld[3:0]" | "ld" => ((frame.outputs_mask >> 3) & 0x0F) as u32,
        "ld4_r" => (frame.outputs_mask & 1) as u32,
        "ld4_g" => ((frame.outputs_mask >> 1) & 1) as u32,
        "ld4_b" => ((frame.outputs_mask >> 2) & 1) as u32,
        "ld5_r" => ((frame.outputs_mask >> 7) & 1) as u32,
        "ld5_g" => ((frame.outputs_mask >> 8) & 1) as u32,
        "ld5_b" => ((frame.outputs_mask >> 9) & 1) as u32,
        "outputs_mask" => frame.outputs_mask as u32,
        "btn[0]" | "btn0" => (frame.physical_inputs_mask & 1) as u32,
        "btn[1]" | "btn1" => ((frame.physical_inputs_mask >> 1) & 1) as u32,
        "sw[0]" | "sw0" => ((frame.physical_inputs_mask >> 2) & 1) as u32,
        "sw[1]" | "sw1" => ((frame.physical_inputs_mask >> 3) & 1) as u32,
        "sw[1:0]" | "sw" => ((frame.physical_inputs_mask >> 2) & 0x03) as u32,
        "btn[2]" | "btn2" => ((frame.physical_inputs_mask >> 4) & 1) as u32,
        "btn[3]" | "btn3" => ((frame.physical_inputs_mask >> 5) & 1) as u32,
        "btn[3:0]" | "btn" => (frame.physical_inputs_mask & 0x33) as u32,
        "physical_inputs_mask" => frame.physical_inputs_mask as u32,
        "status_flags" => frame.status_flags as u32,
        "sim_cycles" => (frame.sim_cycles & 0xFFFF_FFFF) as u32,
        _ => 0,
    }
}

fn signal_width(signal: &str) -> usize {
    match signal {
        "ld[3:0]" | "ld" | "btn[3:0]" | "btn" => 4,
        "sw[1:0]" | "sw" => 2,
        "status_flags" => 8,
        "outputs_mask" | "physical_inputs_mask" => 16,
        "sim_cycles" => 32,
        _ => 1,
    }
}

fn format_bits(val: u32, width: usize) -> String {
    if width <= 1 {
        if (val & 1) == 1 {
            "1".to_string()
        } else {
            "0".to_string()
        }
    } else {
        format!("{val:0width$b}")
    }
}

fn frames_to_waveform(probe_signals: &[String], frames: &[DeviceTelemetryFrame]) -> WaveformData {
    let mut signals = Vec::with_capacity(probe_signals.len());
    let end_time = frames.len().saturating_sub(1) as u64;

    for (idx, name) in probe_signals.iter().enumerate() {
        let width = signal_width(name);
        let radix = if width > 1 {
            WaveRadix::Hex
        } else {
            WaveRadix::Bin
        };

        let mut transitions = Vec::new();
        let mut last: Option<String> = None;

        for (t, frame) in frames.iter().enumerate() {
            let val = extract_signal_value(frame, name);
            let encoded = format_bits(val, width);
            if last.as_ref() != Some(&encoded) {
                transitions.push((t as u64, encoded.clone()));
                last = Some(encoded);
            }
        }

        signals.push(WaveSignal {
            id: format!("ila_{idx}"),
            name: name.clone(),
            width,
            radix,
            transitions,
        });
    }

    WaveformData {
        timescale: "16ms".to_string(),
        end_time,
        signals,
    }
}
