//! Parse elaborated (pre-synthesis) Yosys JSON into a serializable [`RtlGraph`].
//!
//! Unlike the post-synthesis netlist in [`crate::netlist`], the elaborated graph
//! preserves high-level RTL operations (`$dff`, `$mux`, `$add`, `$and`, `$eq`, …)
//! so the schematic viewer can display a readable block diagram.

use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

use crate::netlist::{NetBit, NetlistError, YosysJson};

// ── Public types ────────────────────────────────────────────────────

/// Direction of a port at the top-level module boundary.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum RtlDirection {
    Input,
    Output,
    InOut,
}

/// A port on the top-level module.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct RtlPort {
    pub name: String,
    pub direction: RtlDirection,
    pub bits: Vec<NetBit>,
    /// Bus width (== `bits.len()`).
    pub width: usize,
}

/// A cell (primitive or behavioral) inside the elaborated design.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct RtlCell {
    pub name: String,
    /// Yosys cell type, e.g. `$dff`, `$mux`, `$add`, `$and`, `FDRE`, `LUT6`, …
    pub cell_type: String,
    /// Per-pin direction (`"input"` / `"output"`).
    pub port_directions: BTreeMap<String, String>,
    /// Per-pin signal connections (bit indices or constants).
    pub connections: BTreeMap<String, Vec<NetBit>>,
}

/// A named net in the elaborated module.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct RtlNet {
    pub name: String,
    pub bits: Vec<NetBit>,
    pub width: usize,
}

/// A complete elaborated RTL graph ready for schematic layout.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct RtlGraph {
    pub module_name: String,
    pub ports: Vec<RtlPort>,
    pub cells: Vec<RtlCell>,
    pub nets: Vec<RtlNet>,
}

// ── Helpers ─────────────────────────────────────────────────────────

/// Classify a Yosys cell type for schematic colouring.
///
/// Returns one of:
/// - `"register"` – `$dff`, `$sdff`, `$adff`, `FDRE`, `FDCE`, …
/// - `"mux"` – `$mux`, `$pmux`
/// - `"arithmetic"` – `$add`, `$sub`, `$mul`, `$div`, `$mod`
/// - `"comparison"` – `$eq`, `$ne`, `$lt`, `$le`, `$gt`, `$ge`, `$eqx`, `$nex`
/// - `"logic"` – `$and`, `$or`, `$xor`, `$not`, `$reduce_and`, `$reduce_or`, …
/// - `"memory"` – `$mem`, `$memrd`, `$memwr`, `RAMB18E1`, `RAMB36E1`
/// - `"io"` – `$_BUF_`, `IBUF`, `OBUF`
/// - `"other"` – fallback
pub fn classify_cell_type(cell_type: &str) -> &'static str {
    match cell_type {
        "$dff" | "$sdff" | "$adff" | "$dffe" | "$sdffe" | "$adffe" | "$aldff" | "$dlatch"
        | "FDRE" | "FDSE" | "FDCE" | "FDPE" => "register",

        "$mux" | "$pmux" | "MUXF7" | "MUXF8" => "mux",

        "$add" | "$sub" | "$mul" | "$div" | "$mod" | "$pow" | "$shl" | "$shr" | "$sshl"
        | "$sshr" | "$shift" | "$shiftx" | "DSP48E1" | "CARRY4" => "arithmetic",

        "$eq" | "$ne" | "$lt" | "$le" | "$gt" | "$ge" | "$eqx" | "$nex" => "comparison",

        "$and" | "$or" | "$xor" | "$xnor" | "$not" | "$pos" | "$neg" | "$reduce_and"
        | "$reduce_or" | "$reduce_xor" | "$reduce_xnor" | "$reduce_bool" | "$logic_and"
        | "$logic_or" | "$logic_not" | "LUT1" | "LUT2" | "LUT3" | "LUT4" | "LUT5"
        | "LUT6" => "logic",

        "$mem" | "$memrd" | "$memrd_v2" | "$memwr" | "$memwr_v2" | "$meminit"
        | "RAMB18E1" | "RAMB36E1" => "memory",

        "$_BUF_" | "IBUF" | "OBUF" | "IOBUF" | "BUFG" => "io",

        _ => "other",
    }
}

// ── Parser ──────────────────────────────────────────────────────────

/// Parse elaborated Yosys JSON into an [`RtlGraph`] for the given top module.
///
/// Pass `top_module = None` to select the first module.
pub fn parse_rtl_json(
    json_str: &str,
    top_module: Option<&str>,
) -> Result<RtlGraph, NetlistError> {
    let parsed: YosysJson = serde_json::from_str(json_str)?;
    if parsed.modules.is_empty() {
        return Err(NetlistError::NoModules);
    }

    let (mod_name, module) = match top_module {
        Some(name) => parsed
            .modules
            .get_key_value(name)
            .map(|(k, v)| (k.as_str(), v))
            .ok_or_else(|| NetlistError::ModuleNotFound(name.to_string()))?,
        None => parsed
            .modules
            .iter()
            .next()
            .map(|(k, v)| (k.as_str(), v))
            .ok_or(NetlistError::NoModules)?,
    };

    let ports: Vec<RtlPort> = module
        .ports
        .iter()
        .map(|(name, p)| {
            let direction = match p.direction.as_str() {
                "input" => RtlDirection::Input,
                "output" => RtlDirection::Output,
                _ => RtlDirection::InOut,
            };
            RtlPort {
                name: name.clone(),
                direction,
                bits: p.bits.clone(),
                width: p.bits.len(),
            }
        })
        .collect();

    let cells: Vec<RtlCell> = module
        .cells
        .iter()
        .map(|(name, c)| RtlCell {
            name: name.clone(),
            cell_type: c.cell_type.clone(),
            port_directions: c.port_directions.clone(),
            connections: c.connections.clone(),
        })
        .collect();

    let nets: Vec<RtlNet> = module
        .netnames
        .iter()
        .map(|(name, n)| RtlNet {
            name: name.clone(),
            bits: n.bits.clone(),
            width: n.bits.len(),
        })
        .collect();

    Ok(RtlGraph {
        module_name: mod_name.to_string(),
        ports,
        cells,
        nets,
    })
}

// ── Tests ───────────────────────────────────────────────────────────

#[cfg(test)]
mod tests {
    use super::*;

    const ELABORATED_JSON: &str = r#"{
        "modules": {
            "blinky": {
                "ports": {
                    "clk": { "direction": "input", "bits": [2] },
                    "en":  { "direction": "input", "bits": [3] },
                    "led": { "direction": "output", "bits": [4] }
                },
                "cells": {
                    "$dff_0": {
                        "type": "$dff",
                        "port_directions": { "CLK": "input", "D": "input", "Q": "output" },
                        "connections": { "CLK": [2], "D": [5], "Q": [4] }
                    },
                    "$mux_0": {
                        "type": "$mux",
                        "port_directions": { "A": "input", "B": "input", "S": "input", "Y": "output" },
                        "connections": { "A": [4], "B": [6], "S": [3], "Y": [5] }
                    },
                    "$not_0": {
                        "type": "$not",
                        "port_directions": { "A": "input", "Y": "output" },
                        "connections": { "A": [4], "Y": [6] }
                    }
                },
                "netnames": {
                    "clk":     { "bits": [2] },
                    "en":      { "bits": [3] },
                    "led":     { "bits": [4] },
                    "mux_out": { "bits": [5] },
                    "inv_led": { "bits": [6] }
                }
            }
        }
    }"#;

    #[test]
    fn parse_elaborated_rtl_graph() {
        let graph = parse_rtl_json(ELABORATED_JSON, Some("blinky")).unwrap();
        assert_eq!(graph.module_name, "blinky");
        assert_eq!(graph.ports.len(), 3);
        assert_eq!(graph.cells.len(), 3);
        assert_eq!(graph.nets.len(), 5);

        // Check port directions
        let clk = graph.ports.iter().find(|p| p.name == "clk").unwrap();
        assert_eq!(clk.direction, RtlDirection::Input);
        assert_eq!(clk.width, 1);

        let led = graph.ports.iter().find(|p| p.name == "led").unwrap();
        assert_eq!(led.direction, RtlDirection::Output);

        // Check cell types
        let dff = graph.cells.iter().find(|c| c.name == "$dff_0").unwrap();
        assert_eq!(dff.cell_type, "$dff");
        assert_eq!(classify_cell_type(&dff.cell_type), "register");

        let mux = graph.cells.iter().find(|c| c.name == "$mux_0").unwrap();
        assert_eq!(classify_cell_type(&mux.cell_type), "mux");

        let not = graph.cells.iter().find(|c| c.name == "$not_0").unwrap();
        assert_eq!(classify_cell_type(&not.cell_type), "logic");
    }

    #[test]
    fn parse_rtl_first_module_fallback() {
        let graph = parse_rtl_json(ELABORATED_JSON, None).unwrap();
        assert_eq!(graph.module_name, "blinky");
    }

    #[test]
    fn parse_rtl_missing_module_error() {
        let err = parse_rtl_json(ELABORATED_JSON, Some("missing")).unwrap_err();
        assert!(matches!(err, NetlistError::ModuleNotFound(_)));
    }
}
