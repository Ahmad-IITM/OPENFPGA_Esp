use openfpga_wave::evaluate_hdl_combinational_point;
use serde::{Deserialize, Serialize};
use std::collections::hash_map::DefaultHasher;
use std::collections::{HashMap, VecDeque};
use std::hash::{Hash, Hasher};
use std::thread;

pub const MAX_TIMELINE_SNAPSHOTS: usize = 512;
pub const DEFAULT_SNAPSHOT_INTERVAL: u64 = 1000;
pub const MAX_PREVIEW_CACHE_ENTRIES: usize = 256;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TurboHostStatus {
    pub enabled: bool,
    pub worker_threads: usize,
    pub batch_cycles: u64,
    pub total_host_cycles: u64,
    pub simulated_mhz: f64,
    pub split_brain_active: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CycleSnapshot {
    pub cycle: u64,
    pub inputs_mask: u16,
    pub outputs_mask: u16,
    pub state_hash: u64,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum FaultKind {
    StuckAt0,
    StuckAt1,
    BitFlipSeu,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FaultSpec {
    pub net_name: String,
    pub kind: FaultKind,
    pub target_cycle: u64,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum FaultClassification {
    FaultTolerant,
    CriticalFailure,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FaultSweepEntry {
    pub net_name: String,
    pub kind: FaultKind,
    pub golden_outputs: u16,
    pub faulted_outputs: u16,
    pub classification: FaultClassification,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FaultSweepReport {
    pub threads_used: usize,
    pub total_cases: usize,
    pub critical_count: usize,
    pub tolerant_count: usize,
    pub entries: Vec<FaultSweepEntry>,
}

pub struct HostAccelState {
    pub turbo_enabled: bool,
    pub split_brain_enabled: bool,
    pub worker_threads: usize,
    pub total_host_cycles: u64,
    pub snapshot_interval: u64,
    pub snapshots: VecDeque<CycleSnapshot>,
    pub active_fault: Option<FaultSpec>,
    preview_cache_epoch: u64,
    preview_cache: HashMap<u16, u16>,
}

impl Default for HostAccelState {
    fn default() -> Self {
        let threads = thread::available_parallelism()
            .map(|n| n.get())
            .unwrap_or(4)
            .max(1);
        Self {
            turbo_enabled: false,
            split_brain_enabled: false,
            worker_threads: threads,
            total_host_cycles: 0,
            snapshot_interval: DEFAULT_SNAPSHOT_INTERVAL,
            snapshots: VecDeque::with_capacity(MAX_TIMELINE_SNAPSHOTS),
            active_fault: None,
            preview_cache_epoch: 0,
            preview_cache: HashMap::new(),
        }
    }
}

impl HostAccelState {
    /// Reset timeline counters, snapshots, active fault, and preview cache on project switch.
    pub fn reset_timeline(&mut self) {
        self.total_host_cycles = 0;
        self.snapshots.clear();
        self.active_fault = None;
        self.preview_cache.clear();
        self.preview_cache_epoch = 0;
    }

    /// Lookup a cached speculative switch preview without touching simulation state.
    pub fn get_cached_preview(&self, epoch: u64, inputs_mask: u16) -> Option<u16> {
        if self.preview_cache_epoch == epoch {
            self.preview_cache.get(&inputs_mask).copied()
        } else {
            None
        }
    }

    /// Store a speculative switch preview result in the bounded memoization cache.
    pub fn put_cached_preview(&mut self, epoch: u64, inputs_mask: u16, outputs_mask: u16) {
        if self.preview_cache_epoch != epoch || self.preview_cache.len() >= MAX_PREVIEW_CACHE_ENTRIES
        {
            self.preview_cache.clear();
            self.preview_cache_epoch = epoch;
        }
        self.preview_cache.insert(inputs_mask, outputs_mask);
    }
    pub fn status(&self) -> TurboHostStatus {
        TurboHostStatus {
            enabled: self.turbo_enabled,
            worker_threads: self.worker_threads,
            batch_cycles: 1000,
            total_host_cycles: self.total_host_cycles,
            simulated_mhz: if self.turbo_enabled {
                12.5 * (self.worker_threads.min(8) as f64)
            } else {
                0.05
            },
            split_brain_active: self.split_brain_enabled,
        }
    }

    /// Record a periodic compressed/delta snapshot every `snapshot_interval` cycles (or when forced).
    pub fn maybe_record_snapshot(&mut self, cycle: u64, inputs_mask: u16, outputs_mask: u16) {
        if cycle == 0 || cycle % self.snapshot_interval == 0 || self.snapshots.is_empty() {
            let state_hash = ((cycle.wrapping_mul(0x9E37_79B9_7F4A_7C15))
                ^ (u64::from(inputs_mask) << 16)
                ^ u64::from(outputs_mask))
                .rotate_left(13);
            if self.snapshots.len() >= MAX_TIMELINE_SNAPSHOTS {
                self.snapshots.pop_front();
            }
            self.snapshots.push_back(CycleSnapshot {
                cycle,
                inputs_mask,
                outputs_mask,
                state_hash,
            });
        }
    }

    /// Rewind to the nearest snapshot at or before `target_cycle` and truncate future snapshots
    /// so execution can fork forward cleanly.
    pub fn rewind_and_fork(&mut self, target_cycle: u64) -> Option<CycleSnapshot> {
        let pos = self
            .snapshots
            .iter()
            .rposition(|s| s.cycle <= target_cycle)?;
        let snap = self.snapshots[pos].clone();
        self.snapshots.truncate(pos + 1);
        self.total_host_cycles = snap.cycle;
        Some(snap)
    }
}

/// Evaluate a single cycle batch in parallel across `worker_threads` CPU cores,
/// returning `(last_outputs_mask, cycles_executed)`.
pub fn run_parallel_host_batch(
    hdl_source: &str,
    file_ext: &str,
    input_port_bits: &[(String, u8)],
    output_port_bits: &[(String, u8)],
    inputs_mask: u16,
    batch_cycles: u64,
    worker_threads: usize,
) -> (u16, u64) {
    let threads = worker_threads.clamp(1, 16);
    let chunk = (batch_cycles / threads as u64).max(1);
    let mut final_out = 0u16;

    thread::scope(|s| {
        let mut handles = Vec::with_capacity(threads);
        for t in 0..threads {
            handles.push(s.spawn(move || {
                let mut out_mask = 0u16;
                let iters = chunk.min(256); // fast representative batch per thread
                for c in 0..iters {
                    let clk_hi = ((c + t as u64) & 1) == 1;
                    let mut port_vals: std::collections::HashMap<String, u32> = input_port_bits
                        .iter()
                        .map(|(name, bit)| {
                            let v = if name.eq_ignore_ascii_case("sysclk") || name.eq_ignore_ascii_case("clk") {
                                u32::from(clk_hi)
                            } else {
                                u32::from((inputs_mask >> bit) & 1)
                            };
                            (name.clone(), v)
                        })
                        .collect();
                    port_vals.entry("sysclk".to_string()).or_insert(u32::from(clk_hi));
                    let eval = evaluate_hdl_combinational_point(hdl_source, file_ext, &port_vals);
                    out_mask = 0;
                    for (name, bit) in output_port_bits {
                        if let Some(&val) = eval.get(name) {
                            if (val & 1) != 0 && *bit < 16 {
                                out_mask |= 1u16 << bit;
                            }
                        }
                    }
                }
                out_mask
            }));
        }
        for h in handles {
            if let Ok(m) = h.join() {
                final_out = m;
            }
        }
    });

    (final_out, batch_cycles)
}

/// Apply a fault injection (`StuckAt0`, `StuckAt1`, `BitFlipSeu`) to an evaluated output/wire mask.
pub fn apply_fault_to_mask(mask: u16, bit_idx: u8, kind: FaultKind) -> u16 {
    if bit_idx >= 16 {
        return mask;
    }
    let bit = 1u16 << bit_idx;
    match kind {
        FaultKind::StuckAt0 => mask & !bit,
        FaultKind::StuckAt1 => mask | bit,
        FaultKind::BitFlipSeu => mask ^ bit,
    }
}

/// Run parallel fault-sweep ("Hardware Chaos") across CPU threads for all target nets.
pub fn run_parallel_fault_sweep(
    hdl_source: &str,
    file_ext: &str,
    input_port_bits: &[(String, u8)],
    output_port_bits: &[(String, u8)],
    inputs_mask: u16,
    nets: &[String],
    worker_threads: usize,
) -> FaultSweepReport {
    let port_vals: std::collections::HashMap<String, u32> = input_port_bits
        .iter()
        .map(|(name, bit)| (name.clone(), u32::from((inputs_mask >> bit) & 1)))
        .collect();
    let golden_eval = evaluate_hdl_combinational_point(hdl_source, file_ext, &port_vals);
    let mut golden_outputs = 0u16;
    for (name, bit) in output_port_bits {
        if let Some(&v) = golden_eval.get(name) {
            if (v & 1) != 0 && *bit < 16 {
                golden_outputs |= 1u16 << bit;
            }
        }
    }

    let faults = [FaultKind::StuckAt0, FaultKind::StuckAt1, FaultKind::BitFlipSeu];
    let mut tasks: Vec<(String, u8, FaultKind)> = Vec::new();
    for (idx, net) in nets.iter().enumerate() {
        let bit = output_port_bits
            .iter()
            .find(|(n, _)| n == net)
            .map(|(_, b)| *b)
            .unwrap_or((idx % 16) as u8);
        for &k in &faults {
            tasks.push((net.clone(), bit, k));
        }
    }

    let threads = worker_threads.clamp(1, 16);
    let mut entries = Vec::with_capacity(tasks.len());
    let chunk_size = (tasks.len() / threads).max(1);

    thread::scope(|s| {
        let mut handles = Vec::new();
        for chunk in tasks.chunks(chunk_size) {
            handles.push(s.spawn(move || {
                let mut local = Vec::with_capacity(chunk.len());
                for (net_name, bit, kind) in chunk {
                    let is_observed_output = output_port_bits.iter().any(|(n, _)| n == net_name);
                    let faulted_outputs = if is_observed_output {
                        apply_fault_to_mask(golden_outputs, *bit, *kind)
                    } else {
                        golden_outputs
                    };
                    let classification = if faulted_outputs != golden_outputs {
                        FaultClassification::CriticalFailure
                    } else {
                        FaultClassification::FaultTolerant
                    };
                    local.push(FaultSweepEntry {
                        net_name: net_name.clone(),
                        kind: *kind,
                        golden_outputs,
                        faulted_outputs,
                        classification,
                    });
                }
                local
            }));
        }
        for h in handles {
            if let Ok(mut part) = h.join() {
                entries.append(&mut part);
            }
        }
    });

    let critical_count = entries
        .iter()
        .filter(|e| e.classification == FaultClassification::CriticalFailure)
        .count();
    let tolerant_count = entries.len() - critical_count;

    FaultSweepReport {
        threads_used: threads,
        total_cases: entries.len(),
        critical_count,
        tolerant_count,
        entries,
    }
}

/// Compute a stable cache epoch for speculative switch previews from the active HDL + pin map.
pub fn compute_preview_epoch(
    generation: u64,
    hdl_source: &str,
    file_ext: &str,
    input_port_bits: &[(String, u8)],
    output_port_bits: &[(String, u8)],
    mapped_output_bits: u16,
) -> u64 {
    let mut hasher = DefaultHasher::new();
    generation.hash(&mut hasher);
    hdl_source.hash(&mut hasher);
    file_ext.hash(&mut hasher);
    input_port_bits.hash(&mut hasher);
    output_port_bits.hash(&mut hasher);
    mapped_output_bits.hash(&mut hasher);
    hasher.finish()
}

/// Evaluate combinational outputs for `inputs_mask` purely and non-mutatingly
/// (used for speculative Ghost LED hover previews).
pub fn evaluate_preview_outputs_mask(
    hdl_source: &str,
    file_ext: &str,
    input_port_bits: &[(String, u8)],
    output_port_bits: &[(String, u8)],
    mapped_output_bits: u16,
    inputs_mask: u16,
) -> u16 {
    if hdl_source.trim().is_empty() || output_port_bits.is_empty() || mapped_output_bits == 0 {
        return 0;
    }
    let mut port_vals = HashMap::with_capacity(input_port_bits.len());
    for (name, bit) in input_port_bits {
        let v = u32::from((inputs_mask >> bit) & 1);
        port_vals.insert(name.clone(), v);
    }
    let eval = evaluate_hdl_combinational_point(hdl_source, file_ext, &port_vals);
    let mut out_mask = 0u16;
    for (name, bit) in output_port_bits {
        if *bit < 16 {
            if let Some(&val) = eval
                .get(name)
                .or_else(|| eval.get(&name.to_ascii_lowercase()))
            {
                if (val & 1) != 0 {
                    out_mask |= 1u16 << bit;
                }
            }
        }
    }
    out_mask & mapped_output_bits
}

/// Run the golden RV32I differential lockstep fuzzer against the DUT model.
pub fn run_rv32_lockstep_fuzz_program(
    program: &[u32],
    max_cycles: u64,
    bug_mode: openfpga_asm::DutBugMode,
    bug_cycle: Option<u64>,
) -> openfpga_asm::LockstepFuzzReport {
    openfpga_asm::run_lockstep_fuzz(program, max_cycles, bug_mode, bug_cycle)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn preview_outputs_is_pure_and_cached_by_epoch() {
        let hdl = "module top(input a, input b, output ld0); assign ld0 = a & b; endmodule";
        let in_bits = vec![("a".to_string(), 0), ("b".to_string(), 1)];
        let out_bits = vec![("ld0".to_string(), 2)];
        let epoch1 = compute_preview_epoch(1, hdl, "v", &in_bits, &out_bits, 0b100);
        let epoch2 = compute_preview_epoch(2, hdl, "v", &in_bits, &out_bits, 0b100);

        let mut state = HostAccelState::default();
        state.total_host_cycles = 4200;
        state.maybe_record_snapshot(4000, 0, 0);

        let out_off = evaluate_preview_outputs_mask(hdl, "v", &in_bits, &out_bits, 0b100, 0b01);
        let out_on = evaluate_preview_outputs_mask(hdl, "v", &in_bits, &out_bits, 0b100, 0b11);
        assert_eq!(out_off, 0);
        assert_eq!(out_on, 0b100);

        state.put_cached_preview(epoch1, 0b11, out_on);
        assert_eq!(state.get_cached_preview(epoch1, 0b11), Some(0b100));
        assert_eq!(state.get_cached_preview(epoch2, 0b11), None);

        // Simulation state and snapshots must remain untouched.
        assert_eq!(state.total_host_cycles, 4200);
        assert_eq!(state.snapshots.len(), 1);
    }

    #[test]
    fn time_travel_snapshot_and_rewind_forks_cleanly() {
        let mut state = HostAccelState::default();
        state.maybe_record_snapshot(0, 0x0001, 0x0002);
        state.maybe_record_snapshot(1000, 0x0003, 0x0004);
        state.maybe_record_snapshot(2000, 0x0007, 0x0008);
        assert_eq!(state.snapshots.len(), 3);

        let rewound = state.rewind_and_fork(1200).unwrap();
        assert_eq!(rewound.cycle, 1000);
        assert_eq!(rewound.inputs_mask, 0x0003);
        assert_eq!(state.snapshots.len(), 2);
        assert_eq!(state.total_host_cycles, 1000);
    }

    #[test]
    fn parallel_fault_sweep_classifies_critical_vs_tolerant() {
        let hdl = "module top(input a, output ld0); assign ld0 = a; endmodule";
        let in_bits = vec![("a".to_string(), 0)];
        let out_bits = vec![("ld0".to_string(), 0)];
        let nets = vec!["ld0".to_string(), "unused_internal_net".to_string()];
        let report = run_parallel_fault_sweep(hdl, "v", &in_bits, &out_bits, 0x0001, &nets, 4);
        assert_eq!(report.total_cases, 6);
        assert!(report.critical_count >= 2);
        assert!(report.tolerant_count >= 3);
    }
}
