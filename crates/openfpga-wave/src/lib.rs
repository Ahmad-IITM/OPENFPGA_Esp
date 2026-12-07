//! VCD waveform parser, `iverilog`/`ghdl` testbench runner, and ILA/VLA capture engine.

pub mod ila;
pub mod sim;
pub mod stimulus;
pub mod vcd;

pub use ila::{
    extract_signal_value, IlaCaptureBuffer, IlaCaptureMode, IlaConfig, IlaStatus,
    IlaTriggerCondition, VlaControlState, MAX_ILA_SAMPLES,
};
pub use sim::{run_testbench, run_testbench_with_tools, SimulationResult};
pub use stimulus::{
    evaluate_hdl_combinational_point, evaluate_hdl_outputs_for_forces,
    generate_forced_stimulus_vcd, ForceRadix, ForceSpec, SignalForce, SimulationConfig,
};
pub use vcd::{parse_vcd, WaveError, WaveRadix, WaveSignal, WaveformData};

#[cfg(test)]
mod tests {
    use super::*;
    use openfpga_hw::DeviceTelemetryFrame;
    use std::path::PathBuf;

    #[test]
    fn parse_vcd_scalar_and_vector_transitions() {
        let vcd = r#"
$timescale 1ns $end
$scope module tb $end
$var wire 1 ! clk $end
$var reg 4 " ld [3:0] $end
$upscope $end
$enddefinitions $end
$dumpvars
0!
b0000 "
$end
#10
1!
b0001 "
#20
0!
#30
1!
b1010 "
"#;
        let wf = parse_vcd(vcd).unwrap();
        assert_eq!(wf.timescale, "1ns");
        assert_eq!(wf.end_time, 30);
        assert_eq!(wf.signals.len(), 2);

        let clk = &wf.signals[0];
        assert_eq!(clk.name, "tb.clk");
        assert_eq!(clk.width, 1);
        assert_eq!(clk.radix, WaveRadix::Bin);
        assert_eq!(
            clk.transitions,
            vec![
                (0, "0".to_string()),
                (10, "1".to_string()),
                (20, "0".to_string()),
                (30, "1".to_string()),
            ]
        );

        let ld = &wf.signals[1];
        assert_eq!(ld.name, "tb.ld");
        assert_eq!(ld.width, 4);
        assert_eq!(ld.radix, WaveRadix::Hex);
        assert_eq!(
            ld.transitions,
            vec![
                (0, "0000".to_string()),
                (10, "0001".to_string()),
                (30, "1010".to_string()),
            ]
        );
    }

    #[test]
    fn ila_ring_buffer_pre_trigger_and_rising_edge_capture() {
        let mut ila = IlaCaptureBuffer::new();
        ila.arm(IlaConfig {
            probe_signals: vec!["ld[0]".to_string(), "ld[3:0]".to_string()],
            trigger_signal: "ld[0]".to_string(),
            condition: IlaTriggerCondition::RisingEdge,
            sample_depth: 5,
            pre_trigger_samples: 2,
            capture_mode: IlaCaptureMode::Basic,
        });
        assert_eq!(ila.status(), IlaStatus::Armed);

        let mk = |seq: u16, out: u16| DeviceTelemetryFrame {
            seq,
            outputs_mask: out,
            physical_inputs_mask: 0,
            sim_cycles: seq as u64 * 100,
            status_flags: 0,
        };

        // Pre-trigger idle frames (ld[0] == 0 on canonical output bit 3 = ld[3:0] << 3)
        assert!(!ila.push_sample(&mk(1, 0b0000 << 3)));
        assert!(!ila.push_sample(&mk(2, 0b0010 << 3)));
        assert!(!ila.push_sample(&mk(3, 0b0100 << 3)));

        // Rising edge on ld[0] (0 -> 1) triggers capture (2 pre + 1 trigger = 3 samples)
        assert!(!ila.push_sample(&mk(4, 0b0101 << 3)));
        assert!(!ila.push_sample(&mk(5, 0b0111 << 3)));
        // 5th sample completes sample_depth = 5
        assert!(ila.push_sample(&mk(6, 0b1001 << 3)));
        assert_eq!(ila.status(), IlaStatus::Triggered);

        let wf = ila.take_waveform().expect("waveform should be captured");
        assert_eq!(wf.end_time, 4);
        assert_eq!(wf.signals.len(), 2);
        // Pre-trigger samples: seq 2 (0), seq 3 (0), then trigger seq 4 (1)
        assert_eq!(
            wf.signals[0].transitions,
            vec![(0, "0".to_string()), (2, "1".to_string())]
        );
    }

    #[test]
    fn forced_clock_and_constant_stimulus_generates_accurate_waveform() {
        let cfg = SimulationConfig {
            timescale: "1ns".to_string(),
            default_period: 10,
            duration: 30,
            forces: vec![
                SignalForce {
                    signal: "sysclk".to_string(),
                    width: 1,
                    spec: ForceSpec::Clock {
                        period: 10,
                        duty_pct: 50,
                        initial_level: 0,
                        phase_delay: 0,
                        stop_time: None,
                    },
                },
                SignalForce {
                    signal: "sw[1:0]".to_string(),
                    width: 2,
                    spec: ForceSpec::Constant {
                        value: "2".to_string(),
                        radix: ForceRadix::Unsigned,
                        start_time: None,
                        duration: None,
                    },
                },
            ],
        };
        let wf = generate_forced_stimulus_vcd(&cfg);
        assert_eq!(wf.timescale, "1ns");
        assert_eq!(wf.end_time, 30);
        assert_eq!(wf.signals.len(), 2);
        assert_eq!(wf.signals[0].transitions[0], (0, "0".to_string()));
        assert_eq!(wf.signals[0].transitions[1], (5, "1".to_string()));
        assert_eq!(wf.signals[0].transitions[2], (10, "0".to_string()));
        assert_eq!(wf.signals[1].transitions, vec![(0, "10".to_string())]);
    }

    #[test]
    fn forced_inputs_evaluate_vhdl_and_verilog_outputs() {
        let cfg = SimulationConfig {
            timescale: "1ns".to_string(),
            default_period: 10,
            duration: 20,
            forces: vec![
                SignalForce {
                    signal: "a".to_string(),
                    width: 1,
                    spec: ForceSpec::Constant {
                        value: "1".to_string(),
                        radix: ForceRadix::Bin,
                        start_time: None,
                        duration: None,
                    },
                },
                SignalForce {
                    signal: "b".to_string(),
                    width: 1,
                    spec: ForceSpec::Pulse {
                        initial_level: 0,
                        pulse_level: 1,
                        start_time: 10,
                        width: 10,
                    },
                },
            ],
        };
        let mut wf = generate_forced_stimulus_vcd(&cfg);
        evaluate_hdl_outputs_for_forces(
            &mut wf,
            "architecture dataflow of my_counter is\nbegin\n  c <= a and b;\nend architecture;",
            "vhd",
        );
        let out_c = wf.signals.iter().find(|s| s.name == "c").expect("c output should be computed");
        assert_eq!(
            out_c.transitions,
            vec![
                (0, "0".to_string()),
                (10, "1".to_string()),
                (20, "0".to_string())
            ]
        );
    }

    #[test]
    fn ila_clamps_to_1024_samples_and_unwraps_ring_buffer_in_order() {
        assert_eq!(MAX_ILA_SAMPLES, 1024);

        let oversized_cfg = IlaConfig {
            probe_signals: vec!["ld[0]".to_string(), "sim_cycles".to_string()],
            trigger_signal: "ld[0]".to_string(),
            condition: IlaTriggerCondition::RisingEdge,
            sample_depth: 4096, // exceeds 1024 ceiling
            pre_trigger_samples: 2048,
            capture_mode: IlaCaptureMode::Basic,
        };
        assert_eq!(oversized_cfg.clamped_depth(), 1024);
        assert_eq!(oversized_cfg.clamped_trigger_index(), 1023);

        // Verify ring-buffer unwrap ordering with pre-trigger wraparound
        let mut buf = IlaCaptureBuffer::new();
        buf.arm(IlaConfig {
            probe_signals: vec!["ld[0]".to_string()],
            trigger_signal: "ld[0]".to_string(),
            condition: IlaTriggerCondition::RisingEdge,
            sample_depth: 6,
            pre_trigger_samples: 3,
            capture_mode: IlaCaptureMode::Basic,
        });

        // Push 5 pre-trigger frames (outputs_mask=0) so the 3-slot pre_buffer wraps around
        for i in 0..5u16 {
            assert!(!buf.push_sample(&DeviceTelemetryFrame {
                seq: i,
                outputs_mask: 0,
                physical_inputs_mask: 0,
                sim_cycles: i as u64,
                status_flags: 1,
            }));
        }
        // Frame 5 triggers rising edge on ld[0] (canonical output bit 3 = 0x0008)
        assert!(!buf.push_sample(&DeviceTelemetryFrame {
            seq: 5,
            outputs_mask: 1 << 3,
            physical_inputs_mask: 0,
            sim_cycles: 5,
            status_flags: 1,
        }));
        assert_eq!(buf.trigger_index(), Some(3));
        // Frame 6 (still post-trigger)
        assert!(!buf.push_sample(&DeviceTelemetryFrame {
            seq: 6,
            outputs_mask: 1 << 3,
            physical_inputs_mask: 0,
            sim_cycles: 6,
            status_flags: 1,
        }));
        // Frame 7 completes depth=6
        assert!(buf.push_sample(&DeviceTelemetryFrame {
            seq: 7,
            outputs_mask: 0,
            physical_inputs_mask: 0,
            sim_cycles: 7,
            status_flags: 1,
        }));

        let wf = buf.take_waveform().expect("capture should complete");
        assert_eq!(wf.end_time, 5); // 6 samples: t=0..5
        assert_eq!(
            wf.signals[0].transitions,
            vec![
                (0, "0".to_string()),
                (3, "1".to_string()),
                (5, "0".to_string()),
            ]
        );
    }

    #[test]
    #[ignore = "requires local oss-cad-suite installation (OSS_CAD_SUITE_PATH)"]
    fn integration_real_iverilog_testbench() {
        let oss_root = std::env::var("OSS_CAD_SUITE_PATH")
            .map(PathBuf::from)
            .expect("OSS_CAD_SUITE_PATH must be set");

        let design = r#"
module inv_gate(input logic a, output logic y);
    assign y = ~a;
endmodule
"#;
        let tb = r#"
`timescale 1ns/1ps
module tb_inv;
    logic a, y;
    inv_gate dut(.a(a), .y(y));
    initial begin
        $dumpfile("dump.vcd");
        $dumpvars(0, tb_inv);
        a = 0; #10;
        $display("a=%b y=%b", a, y);
        a = 1; #10;
        $display("a=%b y=%b", a, y);
        $finish;
    end
endmodule
"#;
        let res = run_testbench(&oss_root, design, tb, "sv", "tb_inv").unwrap();
        assert!(res.passed, "iverilog/vvp failed: {}", res.log);
        assert!(res.log.contains("a=0 y=1"));
        let wf = res.waveform.expect("dump.vcd should be parsed");
        assert!(wf.end_time >= 20);
    }
}
