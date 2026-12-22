//! Educational estimated Static Timing Analysis (STA) model for Zynq-7000 (`-1` speed grade).
//!
//! **Disclaimer:** All cell and routing delays in this module are approximate educational
//! estimates and are **not** official AMD/Xilinx Vivado sign-off timing numbers.

use crate::netlist::{compute_utilization, NetBit, UtilizationReport, YosysCell, YosysModule};
use openfpga_xdc::DrcReport;
use petgraph::algo::toposort;
use petgraph::graph::{DiGraph, NodeIndex};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, HashMap};
use thiserror::Error;

/// Approximate `-1` speed-grade cell delays (ns).
pub const LUT_DELAY_NS: f64 = 0.124;
pub const CARRY4_DELAY_NS: f64 = 0.110;
pub const MUXF7_DELAY_NS: f64 = 0.210;
pub const MUXF8_DELAY_NS: f64 = 0.260;
pub const DSP48E1_DELAY_NS: f64 = 2.100;
pub const RAMB_DELAY_NS: f64 = 1.800;

/// Flip-flop clock-to-Q ($T_{cko}$) and setup ($T_{su}$) estimates (ns).
pub const FF_CKO_NS: f64 = 0.456;
pub const FF_SU_NS: f64 = 0.150;

/// Sub-cycle discrete-event timing constants (1 tick = 100 ps).
pub const SUB_TICK_PS: u32 = 100;
pub const LUT_DELAY_TICKS: u32 = 15;
pub const CARRY_DELAY_TICKS: u32 = 3;
pub const T_SETUP_TICKS: u32 = 5;

/// Per-net routing delay heuristic constants (ns).
pub const NET_BASE_ROUTING_NS: f64 = 0.250;
pub const NET_FANOUT_STEP_NS: f64 = 0.060;

/// Errors produced by the educational STA engine.
#[derive(Debug, Error, Clone, PartialEq)]
pub enum StaError {
    #[error("invalid target clock period: {0} ns (must be finite and > 0)")]
    InvalidClockPeriod(f64),

    #[error("combinational loop detected involving `{cell_name}`")]
    CombinationalLoop { cell_name: String },

    #[error("no clock constraint found in XDC report")]
    NoClockInXdc,
}

/// A single node along the reported critical timing path.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct CriticalPathNode {
    pub cell_name: String,
    pub cell_type: String,
    pub incremental_delay_ns: f64,
    pub cumulative_delay_ns: f64,
}

/// Complete Static Timing Analysis and utilization report.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct StaReport {
    pub target_clock_ns: f64,
    pub target_fmax_mhz: f64,
    pub wns_ns: f64,
    pub tns_ns: f64,
    pub achieved_fmax_mhz: f64,
    pub logic_delay_ns: f64,
    pub routing_delay_ns: f64,
    pub critical_path: Vec<CriticalPathNode>,
    pub utilization: UtilizationReport,
    pub is_estimated_model: bool,
    #[serde(default)]
    pub net_delays: Vec<NetDelayEstimate>,
}

/// Sub-cycle combinational delay estimate for a single net/signal.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct NetDelayEstimate {
    pub net_name: String,
    pub lut_levels: u32,
    pub carry_stages: u32,
    pub delay_ticks: u32,
    pub delay_ns: f64,
}

/// Collection of per-net sub-cycle delay estimates for a synthesized module.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct NetDelayReport {
    pub tick_ps: u32,
    pub setup_ticks: u32,
    pub nets: Vec<NetDelayEstimate>,
}

#[derive(Debug, Clone)]
enum TimingNodeKind {
    PrimaryInput {
        port_name: String,
    },
    FfLaunch {
        cell_name: String,
        cell_type: String,
    },
    CombCell {
        cell_name: String,
        cell_type: String,
        cell_delay_ns: f64,
    },
    FfCapture {
        cell_name: String,
        cell_type: String,
    },
    PrimaryOutput {
        port_name: String,
    },
}

impl TimingNodeKind {
    fn display_names(&self) -> (&str, &str) {
        match self {
            Self::PrimaryInput { port_name } => (port_name.as_str(), "INPUT"),
            Self::FfLaunch {
                cell_name,
                cell_type,
            } => (cell_name.as_str(), cell_type.as_str()),
            Self::CombCell {
                cell_name,
                cell_type,
                ..
            } => (cell_name.as_str(), cell_type.as_str()),
            Self::FfCapture {
                cell_name,
                cell_type,
            } => (cell_name.as_str(), cell_type.as_str()),
            Self::PrimaryOutput { port_name } => (port_name.as_str(), "OUTPUT"),
        }
    }

    fn is_launch(&self) -> bool {
        matches!(self, Self::PrimaryInput { .. } | Self::FfLaunch { .. })
    }

    fn launch_delay_ns(&self) -> f64 {
        match self {
            Self::PrimaryInput { .. } => 0.0,
            Self::FfLaunch { .. } => FF_CKO_NS,
            _ => 0.0,
        }
    }

    fn comb_delay_ns(&self) -> f64 {
        match self {
            Self::CombCell { cell_delay_ns, .. } => *cell_delay_ns,
            _ => 0.0,
        }
    }

    fn capture_required_ns(&self, target_clock_ns: f64) -> Option<f64> {
        match self {
            Self::FfCapture { .. } => Some(target_clock_ns - FF_SU_NS),
            Self::PrimaryOutput { .. } => Some(target_clock_ns),
            _ => None,
        }
    }
}

#[derive(Debug, Clone, Copy)]
struct TimingEdge {
    routing_delay_ns: f64,
}

/// Return `true` if the XC7 cell type is a sequential flip-flop primitive.
pub fn is_flip_flop(cell_type: &str) -> bool {
    matches!(cell_type, "FDRE" | "FDSE" | "FDCE" | "FDPE")
}

/// Return the estimated `-1` speed-grade combinational delay (ns) for an XC7 cell.
pub fn estimated_cell_delay_ns(cell_type: &str) -> f64 {
    match cell_type {
        "LUT1" | "LUT2" | "LUT3" | "LUT4" | "LUT5" | "LUT6" => LUT_DELAY_NS,
        "CARRY4" => CARRY4_DELAY_NS,
        "MUXF7" => MUXF7_DELAY_NS,
        "MUXF8" => MUXF8_DELAY_NS,
        "DSP48E1" => DSP48E1_DELAY_NS,
        "RAMB18E1" | "RAMB36E1" => RAMB_DELAY_NS,
        _ => 0.0,
    }
}

/// Return `(delay_ticks, is_lut, is_carry)` for sub-cycle gate-delay modeling (1 tick = 100 ps).
pub fn estimate_cell_delay_ticks(cell_type: &str) -> (u32, bool, bool) {
    match cell_type {
        "LUT1" | "LUT2" | "LUT3" | "LUT4" | "LUT5" | "LUT6" => (LUT_DELAY_TICKS, true, false),
        "CARRY4" => (CARRY_DELAY_TICKS, false, true),
        "MUXF7" | "MUXF8" => (5, false, false),
        "DSP48E1" | "RAMB18E1" | "RAMB36E1" => (20, false, false),
        _ => (0, false, false),
    }
}

/// Parse combinational logic-depth levels from a [`YosysModule`] and compute per-net `delay_ticks`.
pub fn compute_net_delay_estimates(module: &YosysModule) -> Result<NetDelayReport, StaError> {
    let mut graph: DiGraph<(u32, bool, bool), ()> = DiGraph::new();
    let mut net_driver: HashMap<u64, NodeIndex> = HashMap::new();
    let mut net_sinks: BTreeMap<u64, Vec<NodeIndex>> = BTreeMap::new();

    for port in module.ports.values() {
        if port.direction == "input" {
            let idx = graph.add_node((0, false, false));
            for bit in &port.bits {
                if let NetBit::Signal(sig) = bit {
                    net_driver.insert(*sig, idx);
                }
            }
        }
    }

    for cell in module.cells.values() {
        if is_flip_flop(&cell.cell_type) {
            let launch_idx = graph.add_node((0, false, false));
            for (pin_name, bits) in &cell.connections {
                if !is_clock_pin(pin_name) && is_output_pin(cell, pin_name) {
                    for bit in bits {
                        if let NetBit::Signal(sig) = bit {
                            net_driver.insert(*sig, launch_idx);
                        }
                    }
                }
            }
        } else {
            let spec = estimate_cell_delay_ticks(&cell.cell_type);
            let comb_idx = graph.add_node(spec);
            for (pin_name, bits) in &cell.connections {
                if is_clock_pin(pin_name) {
                    continue;
                }
                if is_output_pin(cell, pin_name) {
                    for bit in bits {
                        if let NetBit::Signal(sig) = bit {
                            net_driver.insert(*sig, comb_idx);
                        }
                    }
                } else {
                    for bit in bits {
                        if let NetBit::Signal(sig) = bit {
                            net_sinks.entry(*sig).or_default().push(comb_idx);
                        }
                    }
                }
            }
        }
    }

    for (sig, sinks) in &net_sinks {
        if let Some(&driver_idx) = net_driver.get(sig) {
            for &sink_idx in sinks {
                graph.add_edge(driver_idx, sink_idx, ());
            }
        }
    }

    let topo = toposort(&graph, None).map_err(|_| StaError::CombinationalLoop {
        cell_name: "net_delay_eval".to_string(),
    })?;

    let mut ticks_dp = vec![0u32; graph.node_count()];
    let mut lut_dp = vec![0u32; graph.node_count()];
    let mut carry_dp = vec![0u32; graph.node_count()];

    for &u in &topo {
        let (cell_ticks, is_lut, is_carry) = graph[u];
        let u_ticks = ticks_dp[u.index()] + cell_ticks;
        let u_luts = lut_dp[u.index()] + u32::from(is_lut);
        let u_carries = carry_dp[u.index()] + u32::from(is_carry);
        ticks_dp[u.index()] = u_ticks;
        lut_dp[u.index()] = u_luts;
        carry_dp[u.index()] = u_carries;

        let mut edges = graph.neighbors(u).detach();
        while let Some((_, v)) = edges.next(&graph) {
            if u_ticks > ticks_dp[v.index()] {
                ticks_dp[v.index()] = u_ticks;
                lut_dp[v.index()] = u_luts;
                carry_dp[v.index()] = u_carries;
            }
        }
    }

    let mut nets = Vec::new();
    for (net_name, net) in &module.netnames {
        let mut max_ticks = 0u32;
        let mut max_luts = 0u32;
        let mut max_carries = 0u32;
        for bit in &net.bits {
            if let NetBit::Signal(sig) = bit {
                if let Some(&drv) = net_driver.get(sig) {
                    max_ticks = max_ticks.max(ticks_dp[drv.index()]);
                    max_luts = max_luts.max(lut_dp[drv.index()]);
                    max_carries = max_carries.max(carry_dp[drv.index()]);
                }
            }
        }
        nets.push(NetDelayEstimate {
            net_name: net_name.clone(),
            lut_levels: max_luts,
            carry_stages: max_carries,
            delay_ticks: max_ticks,
            delay_ns: (f64::from(max_ticks) * f64::from(SUB_TICK_PS)) / 1000.0,
        });
    }
    nets.sort_by(|a, b| b.delay_ticks.cmp(&a.delay_ticks).then(a.net_name.cmp(&b.net_name)));

    Ok(NetDelayReport {
        tick_ps: SUB_TICK_PS,
        setup_ticks: T_SETUP_TICKS,
        nets,
    })
}

/// Compute the per-net routing delay heuristic (ns) from sink fanout.
pub fn estimated_net_routing_ns(fanout: usize) -> f64 {
    if fanout == 0 {
        0.0
    } else {
        NET_BASE_ROUTING_NS + NET_FANOUT_STEP_NS * (fanout.saturating_sub(1) as f64)
    }
}

/// Run educational STA on a [`YosysModule`] using the first clock constraint in [`DrcReport`].
pub fn run_sta_with_xdc(module: &YosysModule, xdc_report: &DrcReport) -> Result<StaReport, StaError> {
    let clock = xdc_report.clocks.first().ok_or(StaError::NoClockInXdc)?;
    run_sta(module, clock.period_ns)
}

/// Run educational STA on a [`YosysModule`] against `target_clock_ns`.
pub fn run_sta(module: &YosysModule, target_clock_ns: f64) -> Result<StaReport, StaError> {
    if !target_clock_ns.is_finite() || target_clock_ns <= 0.0 {
        return Err(StaError::InvalidClockPeriod(target_clock_ns));
    }

    let utilization = compute_utilization(module);
    let mut graph: DiGraph<TimingNodeKind, TimingEdge> = DiGraph::new();

    // Signal ID -> driving NodeIndex
    let mut net_driver: HashMap<u64, NodeIndex> = HashMap::new();
    // Signal ID -> list of sink NodeIndex
    let mut net_sinks: BTreeMap<u64, Vec<NodeIndex>> = BTreeMap::new();
    let mut capture_nodes: Vec<NodeIndex> = Vec::new();

    // 1. Primary inputs and primary outputs
    for (port_name, port) in &module.ports {
        match port.direction.as_str() {
            "input" => {
                let idx = graph.add_node(TimingNodeKind::PrimaryInput {
                    port_name: port_name.clone(),
                });
                for bit in &port.bits {
                    if let NetBit::Signal(sig) = bit {
                        net_driver.insert(*sig, idx);
                    }
                }
            }
            "output" => {
                let idx = graph.add_node(TimingNodeKind::PrimaryOutput {
                    port_name: port_name.clone(),
                });
                capture_nodes.push(idx);
                for bit in &port.bits {
                    if let NetBit::Signal(sig) = bit {
                        net_sinks.entry(*sig).or_default().push(idx);
                    }
                }
            }
            _ => {}
        }
    }

    // 2. Cells (splitting FFs into Launch/Capture to break sequential loops cleanly)
    for (cell_name, cell) in &module.cells {
        if is_flip_flop(&cell.cell_type) {
            let launch_idx = graph.add_node(TimingNodeKind::FfLaunch {
                cell_name: cell_name.clone(),
                cell_type: cell.cell_type.clone(),
            });
            let capture_idx = graph.add_node(TimingNodeKind::FfCapture {
                cell_name: cell_name.clone(),
                cell_type: cell.cell_type.clone(),
            });
            capture_nodes.push(capture_idx);

            for (pin_name, bits) in &cell.connections {
                if is_clock_pin(pin_name) {
                    continue;
                }
                if is_output_pin(cell, pin_name) {
                    for bit in bits {
                        if let NetBit::Signal(sig) = bit {
                            net_driver.insert(*sig, launch_idx);
                        }
                    }
                } else if pin_name == "D" || !cell.connections.contains_key("D") {
                    for bit in bits {
                        if let NetBit::Signal(sig) = bit {
                            net_sinks.entry(*sig).or_default().push(capture_idx);
                        }
                    }
                }
            }
        } else {
            let cell_delay_ns = estimated_cell_delay_ns(&cell.cell_type);
            let comb_idx = graph.add_node(TimingNodeKind::CombCell {
                cell_name: cell_name.clone(),
                cell_type: cell.cell_type.clone(),
                cell_delay_ns,
            });

            for (pin_name, bits) in &cell.connections {
                if is_clock_pin(pin_name) {
                    continue;
                }
                if is_output_pin(cell, pin_name) {
                    for bit in bits {
                        if let NetBit::Signal(sig) = bit {
                            net_driver.insert(*sig, comb_idx);
                        }
                    }
                } else {
                    for bit in bits {
                        if let NetBit::Signal(sig) = bit {
                            net_sinks.entry(*sig).or_default().push(comb_idx);
                        }
                    }
                }
            }
        }
    }

    // 3. Connect drivers to sinks with per-net routing delay heuristic
    for (sig, sinks) in &net_sinks {
        let Some(&driver_idx) = net_driver.get(sig) else {
            continue;
        };
        let routing_delay_ns = estimated_net_routing_ns(sinks.len());
        for &sink_idx in sinks {
            graph.add_edge(driver_idx, sink_idx, TimingEdge { routing_delay_ns });
        }
    }

    // 4. Topological sort (also detects combinational cycles)
    let topo_order = toposort(&graph, None).map_err(|cycle| {
        let (name, _) = graph[cycle.node_id()].display_names();
        StaError::CombinationalLoop {
            cell_name: name.to_string(),
        }
    })?;

    // 5. Topological longest-path DP
    let node_count = graph.node_count();
    let mut arrival = vec![f64::NEG_INFINITY; node_count];
    let mut logic_accum = vec![0.0; node_count];
    let mut routing_accum = vec![0.0; node_count];
    let mut pred: Vec<Option<(NodeIndex, f64)>> = vec![None; node_count];

    for &idx in &topo_order {
        let node = &graph[idx];
        if node.is_launch() {
            let t_launch = node.launch_delay_ns();
            arrival[idx.index()] = t_launch;
            logic_accum[idx.index()] = t_launch;
            routing_accum[idx.index()] = 0.0;
        }
    }

    for &u in &topo_order {
        let u_arr = arrival[u.index()];
        if !u_arr.is_finite() {
            continue;
        }
        let mut edges = graph.neighbors(u).detach();
        while let Some((edge_idx, v)) = edges.next(&graph) {
            let edge_routing = graph[edge_idx].routing_delay_ns;
            let v_logic = graph[v].comb_delay_ns();
            let inc = edge_routing + v_logic;
            let cand = u_arr + inc;
            if cand > arrival[v.index()] {
                arrival[v.index()] = cand;
                logic_accum[v.index()] = logic_accum[u.index()] + v_logic;
                routing_accum[v.index()] = routing_accum[u.index()] + edge_routing;
                pred[v.index()] = Some((u, inc));
            }
        }
    }

    // 6. Evaluate capture endpoints for WNS, TNS, and critical path
    let mut worst_slack = f64::INFINITY;
    let mut worst_capture: Option<NodeIndex> = None;
    let mut tns_ns = 0.0;

    for &cap in &capture_nodes {
        let cap_arr = arrival[cap.index()];
        if !cap_arr.is_finite() {
            continue;
        }
        let Some(required) = graph[cap].capture_required_ns(target_clock_ns) else {
            continue;
        };
        let slack = required - cap_arr;
        if slack < 0.0 {
            tns_ns += slack;
        }
        if slack < worst_slack {
            worst_slack = slack;
            worst_capture = Some(cap);
        }
    }

    let (wns_ns, logic_delay_ns, routing_delay_ns, critical_path) = match worst_capture {
        Some(cap) => {
            let mut rev_path = Vec::new();
            let mut cur = Some(cap);
            while let Some(node_idx) = cur {
                let (cell_name, cell_type) = graph[node_idx].display_names();
                let inc = match pred[node_idx.index()] {
                    Some((_, step_inc)) => step_inc,
                    None => graph[node_idx].launch_delay_ns(),
                };
                rev_path.push(CriticalPathNode {
                    cell_name: cell_name.to_string(),
                    cell_type: cell_type.to_string(),
                    incremental_delay_ns: inc,
                    cumulative_delay_ns: arrival[node_idx.index()],
                });
                cur = pred[node_idx.index()].map(|(p, _)| p);
            }
            rev_path.reverse();

            (
                worst_slack,
                logic_accum[cap.index()],
                routing_accum[cap.index()],
                rev_path,
            )
        }
        None => (0.0, 0.0, 0.0, Vec::new()),
    };

    let target_fmax_mhz = 1000.0 / target_clock_ns;
    let achieved_period_ns = (target_clock_ns - wns_ns).max(1e-6);
    let achieved_fmax_mhz = if worst_capture.is_some() {
        1000.0 / achieved_period_ns
    } else {
        target_fmax_mhz
    };

    let net_delays = compute_net_delay_estimates(module)
        .map(|r| r.nets)
        .unwrap_or_default();

    Ok(StaReport {
        target_clock_ns,
        target_fmax_mhz,
        wns_ns,
        tns_ns,
        achieved_fmax_mhz,
        logic_delay_ns,
        routing_delay_ns,
        critical_path,
        utilization,
        is_estimated_model: true,
        net_delays,
    })
}

fn is_clock_pin(pin_name: &str) -> bool {
    matches!(pin_name, "C" | "CLK" | "G")
}

fn is_output_pin(cell: &YosysCell, pin_name: &str) -> bool {
    if let Some(dir) = cell.port_directions.get(pin_name) {
        return dir == "output";
    }
    matches!(
        pin_name,
        "O" | "Y" | "Q" | "CO" | "DO" | "DOA" | "DOB" | "P"
    )
}

#[cfg(test)]
mod delay_tests {
    use super::*;
    use crate::netlist::parse_yosys_json;

    #[test]
    fn computes_sub_cycle_net_delay_ticks_from_lut_and_carry_depth() {
        let json = r#"{
            "modules": {
                "comb_depth": {
                    "ports": {
                        "a": { "direction": "input", "bits": [2] },
                        "b": { "direction": "input", "bits": [3] },
                        "y": { "direction": "output", "bits": [6] }
                    },
                    "cells": {
                        "u_lut1": {
                            "type": "LUT2",
                            "port_directions": { "I0": "input", "I1": "input", "O": "output" },
                            "connections": { "I0": [2], "I1": [3], "O": [4] }
                        },
                        "u_carry": {
                            "type": "CARRY4",
                            "port_directions": { "CI": "input", "CO": "output" },
                            "connections": { "CI": [4], "CO": [5] }
                        },
                        "u_lut2": {
                            "type": "LUT4",
                            "port_directions": { "I0": "input", "O": "output" },
                            "connections": { "I0": [5], "O": [6] }
                        }
                    },
                    "netnames": {
                        "n_lut1": { "bits": [4] },
                        "n_carry": { "bits": [5] },
                        "y": { "bits": [6] }
                    }
                }
            }
        }"#;
        let netlist = parse_yosys_json(json).unwrap();
        let module = netlist.modules.get("comb_depth").unwrap();
        let report = compute_net_delay_estimates(module).unwrap();
        assert_eq!(report.tick_ps, 100);
        assert_eq!(report.setup_ticks, 5);
        let y_est = report.nets.iter().find(|n| n.net_name == "y").unwrap();
        assert_eq!(y_est.lut_levels, 2);
        assert_eq!(y_est.carry_stages, 1);
        assert_eq!(y_est.delay_ticks, 15 + 3 + 15);
    }
}
