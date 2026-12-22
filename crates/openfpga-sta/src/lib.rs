//! XC7 utilization, native Windows Yosys runner, RTL elaboration, and educational `petgraph` STA engine.

pub mod cxxrtl;
pub mod diagnostics;
pub mod netlist;
pub mod rtl;
pub mod timing;
pub mod yosys;

pub use cxxrtl::{
    extract_cxxrtl_struct_name, generate_pin_map_header, mangle_cxxrtl_ident,
    verify_cxxrtl_pin_map_match,
};
pub use diagnostics::{parse_tool_diagnostics, DiagnosticItem, DiagnosticSeverity};

pub use netlist::{
    compute_utilization, parse_yosys_json, select_module, NetBit, NetlistError, UtilizationReport,
    YosysCell, YosysJson, YosysModule, YosysNetname, YosysPort, Z720_MAX_BRAM36, Z720_MAX_DSP48,
    Z720_MAX_FFS, Z720_MAX_LUTS,
};
pub use rtl::{classify_cell_type, parse_rtl_json, RtlCell, RtlDirection, RtlGraph, RtlNet, RtlPort};
pub use timing::{
    compute_net_delay_estimates, estimate_cell_delay_ticks, estimated_cell_delay_ns,
    estimated_net_routing_ns, is_flip_flop, run_sta, run_sta_with_xdc, CriticalPathNode,
    NetDelayEstimate, NetDelayReport, StaError, StaReport, CARRY_DELAY_TICKS, LUT_DELAY_TICKS,
    SUB_TICK_PS, T_SETUP_TICKS,
};
pub use yosys::{HdlLanguage, YosysConfig, YosysError, YosysOutput, YosysRunner};

#[cfg(test)]
mod tests {
    use super::*;
    use openfpga_xdc::validate_xdc;
    use std::path::PathBuf;

    #[test]
    fn clean_two_stage_pipeline_positive_wns_and_utilization() {
        let json = r#"{
            "modules": {
                "pipeline2": {
                    "ports": {
                        "clk": { "direction": "input", "bits": [2] },
                        "in_a": { "direction": "input", "bits": [3] },
                        "out_q": { "direction": "output", "bits": [6] }
                    },
                    "cells": {
                        "ff_stage1": {
                            "type": "FDRE",
                            "port_directions": { "C": "input", "D": "input", "Q": "output" },
                            "connections": { "C": [2], "D": [3], "Q": [4] }
                        },
                        "comb_lut": {
                            "type": "LUT2",
                            "port_directions": { "I0": "input", "I1": "input", "O": "output" },
                            "connections": { "I0": [4], "I1": [3], "O": [5] }
                        },
                        "ff_stage2": {
                            "type": "FDRE",
                            "port_directions": { "C": "input", "D": "input", "Q": "output" },
                            "connections": { "C": [2], "D": [5], "Q": [6] }
                        }
                    },
                    "netnames": {
                        "clk": { "bits": [2] },
                        "in_a": { "bits": [3] },
                        "s1": { "bits": [4] },
                        "s2": { "bits": [5] },
                        "out_q": { "bits": [6] }
                    }
                }
            }
        }"#;

        let xdc = r#"
set_property -dict { PACKAGE_PIN H16 IOSTANDARD LVCMOS33 } [get_ports { clk }]
create_clock -add -name sys_clk -period 10.0 -waveform {0 5} [get_ports { clk }]
"#;
        let xdc_report = validate_xdc(xdc).unwrap();
        let netlist = parse_yosys_json(json).unwrap();
        let (_, module) = select_module(&netlist, Some("pipeline2")).unwrap();

        let report = run_sta_with_xdc(module, &xdc_report).unwrap();
        assert!(report.is_estimated_model);
        assert!(report.wns_ns > 0.0, "expected positive WNS, got {}", report.wns_ns);
        assert_eq!(report.tns_ns, 0.0);
        assert!(report.achieved_fmax_mhz > report.target_fmax_mhz);
        assert_eq!(report.utilization.lut2, 1);
        assert_eq!(report.utilization.total_luts, 1);
        assert_eq!(report.utilization.ffs, 2);
        assert!((report.utilization.lut_pct - (1.0 / 53_200.0) * 100.0).abs() < 1e-9);
        assert!((report.utilization.ff_pct - (2.0 / 106_400.0) * 100.0).abs() < 1e-9);
        assert!(report.logic_delay_ns > 0.0);
        assert!(report.routing_delay_ns > 0.0);
        assert!(!report.critical_path.is_empty());
    }

    #[test]
    fn deep_lut_chain_fails_125mhz_timing_with_negative_wns_and_tns() {
        // Build a 22-LUT combinational chain between ff_launch and ff_capture
        let mut cells_json = Vec::new();
        cells_json.push(
            r#""ff_launch": {
                "type": "FDRE",
                "port_directions": { "C": "input", "D": "input", "Q": "output" },
                "connections": { "C": [2], "D": [3], "Q": [10] }
            }"#
            .to_string(),
        );

        for i in 0..22 {
            let in_sig = 10 + i;
            let out_sig = 11 + i;
            cells_json.push(format!(
                r#""lut_{i}": {{
                    "type": "LUT6",
                    "port_directions": {{ "I0": "input", "O": "output" }},
                    "connections": {{ "I0": [{in_sig}], "O": [{out_sig}] }}
                }}"#
            ));
        }

        cells_json.push(
            r#""ff_capture": {
                "type": "FDRE",
                "port_directions": { "C": "input", "D": "input", "Q": "output" },
                "connections": { "C": [2], "D": [32], "Q": [33] }
            }"#
            .to_string(),
        );

        let json = format!(
            r#"{{
                "modules": {{
                    "deep_chain": {{
                        "ports": {{
                            "clk": {{ "direction": "input", "bits": [2] }},
                            "d": {{ "direction": "input", "bits": [3] }},
                            "q": {{ "direction": "output", "bits": [33] }}
                        }},
                        "cells": {{ {} }},
                        "netnames": {{}}
                    }}
                }}
            }}"#,
            cells_json.join(",")
        );

        let netlist = parse_yosys_json(&json).unwrap();
        let (_, module) = select_module(&netlist, Some("deep_chain")).unwrap();
        let report = run_sta(module, 8.0).unwrap(); // 125 MHz

        assert!(report.is_estimated_model);
        assert!((report.target_fmax_mhz - 125.0).abs() < 1e-6);
        assert!(report.wns_ns < 0.0, "expected negative WNS, got {}", report.wns_ns);
        assert!(report.tns_ns < 0.0, "expected negative TNS, got {}", report.tns_ns);
        assert!(
            report.achieved_fmax_mhz < 125.0,
            "expected achieved Fmax < 125 MHz, got {}",
            report.achieved_fmax_mhz
        );
        assert_eq!(report.utilization.lut6, 22);
        assert_eq!(report.utilization.ffs, 2);
        assert_eq!(report.critical_path.len(), 24); // ff_launch + 22 LUTs + ff_capture
    }

    #[test]
    fn combinational_loop_returns_sta_error() {
        let json = r#"{
            "modules": {
                "comb_loop": {
                    "ports": {
                        "a": { "direction": "input", "bits": [2] },
                        "y": { "direction": "output", "bits": [4] }
                    },
                    "cells": {
                        "lut_a": {
                            "type": "LUT2",
                            "port_directions": { "I0": "input", "I1": "input", "O": "output" },
                            "connections": { "I0": [2], "I1": [4], "O": [3] }
                        },
                        "lut_b": {
                            "type": "LUT1",
                            "port_directions": { "I0": "input", "O": "output" },
                            "connections": { "I0": [3], "O": [4] }
                        }
                    },
                    "netnames": {}
                }
            }
        }"#;

        let netlist = parse_yosys_json(json).unwrap();
        let (_, module) = select_module(&netlist, Some("comb_loop")).unwrap();
        let err = run_sta(module, 10.0).unwrap_err();
        assert!(matches!(err, StaError::CombinationalLoop { .. }));
    }

    #[test]
    fn parse_elaborated_rtl_graph_via_public_api() {
        let json = r#"{
            "modules": {
                "counter": {
                    "ports": {
                        "clk": { "direction": "input", "bits": [2] },
                        "cnt": { "direction": "output", "bits": [3, 4, 5, 6] }
                    },
                    "cells": {
                        "$add_0": {
                            "type": "$add",
                            "port_directions": { "A": "input", "B": "input", "Y": "output" },
                            "connections": { "A": [3, 4, 5, 6], "B": ["1"], "Y": [7, 8, 9, 10] }
                        },
                        "$dff_0": {
                            "type": "$dff",
                            "port_directions": { "CLK": "input", "D": "input", "Q": "output" },
                            "connections": { "CLK": [2], "D": [7, 8, 9, 10], "Q": [3, 4, 5, 6] }
                        }
                    },
                    "netnames": {
                        "clk": { "bits": [2] },
                        "cnt": { "bits": [3, 4, 5, 6] },
                        "next_cnt": { "bits": [7, 8, 9, 10] }
                    }
                }
            }
        }"#;

        let graph = parse_rtl_json(json, Some("counter")).unwrap();
        assert_eq!(graph.module_name, "counter");
        assert_eq!(graph.ports.len(), 2);
        assert_eq!(graph.cells.len(), 2);
        assert_eq!(graph.nets.len(), 3);

        let cnt_port = graph.ports.iter().find(|p| p.name == "cnt").unwrap();
        assert_eq!(cnt_port.direction, RtlDirection::Output);
        assert_eq!(cnt_port.width, 4);

        assert_eq!(classify_cell_type("$add"), "arithmetic");
        assert_eq!(classify_cell_type("$dff"), "register");
    }

    #[test]
    #[ignore = "requires local oss-cad-suite installation (OSS_CAD_SUITE_PATH)"]
    fn integration_real_yosys_synth_xilinx() {
        let runner = YosysRunner::default();
        let temp_dir = std::env::temp_dir().join("openfpga_sta_yosys_test");
        std::fs::create_dir_all(&temp_dir).unwrap();

        let sv_path = temp_dir.join("blink.sv");
        let json_path = temp_dir.join("blink.json");
        std::fs::write(
            &sv_path,
            r#"
module blink(input logic clk, input logic en, output logic led);
    always_ff @(posedge clk) begin
        if (en) led <= ~led;
    end
endmodule
"#,
        )
        .unwrap();

        let out = runner
            .synthesize(&[PathBuf::from(&sv_path)], "blink", &json_path)
            .expect("yosys synthesis should succeed when OSS_CAD_SUITE_PATH is set");
        let raw_json = std::fs::read_to_string(&out.json_path).unwrap();
        let netlist = parse_yosys_json(&raw_json).unwrap();
        let (_, module) = select_module(&netlist, Some("blink")).unwrap();
        let report = run_sta(module, 8.0).unwrap();
        assert!(report.utilization.ffs >= 1);
    }
}
