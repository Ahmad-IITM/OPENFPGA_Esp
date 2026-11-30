use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use thiserror::Error;

/// Virtual Z7-20 (XC7Z020) device capacity constants.
pub const Z720_MAX_LUTS: usize = 53_200;
pub const Z720_MAX_FFS: usize = 106_400;
pub const Z720_MAX_BRAM36: usize = 140;
pub const Z720_MAX_DSP48: usize = 220;

/// Errors produced while parsing a Yosys JSON netlist.
#[derive(Debug, Error)]
pub enum NetlistError {
    #[error("failed to parse Yosys JSON: {0}")]
    JsonParse(#[from] serde_json::Error),

    #[error("Yosys JSON contains no modules")]
    NoModules,

    #[error("top module `{0}` not found in Yosys JSON")]
    ModuleNotFound(String),
}

/// A single wire bit or constant in Yosys JSON (`2`, `"0"`, `"1"`, `"x"`, `"z"`).
#[derive(Debug, Clone, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(untagged)]
pub enum NetBit {
    Signal(u64),
    Constant(String),
}

/// Root Yosys JSON netlist document.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct YosysJson {
    #[serde(default)]
    pub modules: BTreeMap<String, YosysModule>,
}

/// A synthesized module inside a Yosys JSON netlist.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct YosysModule {
    #[serde(default)]
    pub ports: BTreeMap<String, YosysPort>,
    #[serde(default)]
    pub cells: BTreeMap<String, YosysCell>,
    #[serde(default)]
    pub netnames: BTreeMap<String, YosysNetname>,
}

/// A top-level port on a [`YosysModule`].
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct YosysPort {
    pub direction: String,
    #[serde(default)]
    pub bits: Vec<NetBit>,
}

/// A primitive cell instance inside a [`YosysModule`].
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct YosysCell {
    #[serde(rename = "type")]
    pub cell_type: String,
    #[serde(default)]
    pub port_directions: BTreeMap<String, String>,
    #[serde(default)]
    pub connections: BTreeMap<String, Vec<NetBit>>,
}

/// A named net entry inside a [`YosysModule`].
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct YosysNetname {
    #[serde(default)]
    pub bits: Vec<NetBit>,
}

/// XC7 resource counts and Virtual Z7-20 utilization percentages.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct UtilizationReport {
    pub lut1: usize,
    pub lut2: usize,
    pub lut3: usize,
    pub lut4: usize,
    pub lut5: usize,
    pub lut6: usize,
    pub total_luts: usize,
    pub ffs: usize,
    pub carry4: usize,
    pub muxf7: usize,
    pub muxf8: usize,
    pub ramb18e1: usize,
    pub ramb36e1: usize,
    pub bram36_equiv: f64,
    pub dsp48e1: usize,
    pub ibuf: usize,
    pub obuf: usize,
    pub lut_pct: f64,
    pub ff_pct: f64,
    pub bram_pct: f64,
    pub dsp_pct: f64,
}

/// Parse a Yosys JSON string into a [`YosysJson`] netlist.
pub fn parse_yosys_json(json_str: &str) -> Result<YosysJson, NetlistError> {
    let parsed: YosysJson = serde_json::from_str(json_str)?;
    if parsed.modules.is_empty() {
        return Err(NetlistError::NoModules);
    }
    Ok(parsed)
}

/// Select the target module from a [`YosysJson`] netlist.
///
/// If `top` is `None`, selects the first module in sorted order.
pub fn select_module<'a>(
    json: &'a YosysJson,
    top: Option<&str>,
) -> Result<(&'a str, &'a YosysModule), NetlistError> {
    match top {
        Some(name) => json
            .modules
            .get_key_value(name)
            .map(|(k, v)| (k.as_str(), v))
            .ok_or_else(|| NetlistError::ModuleNotFound(name.to_string())),
        None => json
            .modules
            .iter()
            .next()
            .map(|(k, v)| (k.as_str(), v))
            .ok_or(NetlistError::NoModules),
    }
}

/// Count XC7 primitives in a [`YosysModule`] and compute Virtual Z7-20 utilization.
pub fn compute_utilization(module: &YosysModule) -> UtilizationReport {
    let mut report = UtilizationReport::default();

    for cell in module.cells.values() {
        match cell.cell_type.as_str() {
            "LUT1" => report.lut1 += 1,
            "LUT2" => report.lut2 += 1,
            "LUT3" => report.lut3 += 1,
            "LUT4" => report.lut4 += 1,
            "LUT5" => report.lut5 += 1,
            "LUT6" => report.lut6 += 1,
            "FDRE" | "FDSE" | "FDCE" | "FDPE" => report.ffs += 1,
            "CARRY4" => report.carry4 += 1,
            "MUXF7" => report.muxf7 += 1,
            "MUXF8" => report.muxf8 += 1,
            "RAMB18E1" => report.ramb18e1 += 1,
            "RAMB36E1" => report.ramb36e1 += 1,
            "DSP48E1" => report.dsp48e1 += 1,
            "IBUF" => report.ibuf += 1,
            "OBUF" => report.obuf += 1,
            _ => {}
        }
    }

    report.total_luts =
        report.lut1 + report.lut2 + report.lut3 + report.lut4 + report.lut5 + report.lut6;
    report.bram36_equiv = report.ramb36e1 as f64 + (report.ramb18e1 as f64 * 0.5);

    report.lut_pct = (report.total_luts as f64 / Z720_MAX_LUTS as f64) * 100.0;
    report.ff_pct = (report.ffs as f64 / Z720_MAX_FFS as f64) * 100.0;
    report.bram_pct = (report.bram36_equiv / Z720_MAX_BRAM36 as f64) * 100.0;
    report.dsp_pct = (report.dsp48e1 as f64 / Z720_MAX_DSP48 as f64) * 100.0;

    report
}
