//! VCD waveform parser, `iverilog`/`ghdl` testbench runner, and ILA/VLA capture engine.

pub mod ila;
pub mod sim;
pub mod stimulus;
pub mod vcd;

pub use ila::{
    extract_signal_value, IlaCaptureBuffer, IlaCaptureMode, IlaConfig, IlaStatus,
    IlaTriggerCondition, VlaControlState,
};
pub use sim::{run_testbench, SimulationResult};
pub use stimulus::{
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

        // Pre-trigger idle frames (ld[0] == 0)
        assert!(!ila.push_sample(&mk(1, 0b0000)));
        assert!(!ila.push_sample(&mk(2, 0b0010)));
        assert!(!ila.push_sample(&mk(3, 0b0100)));

        // Rising edge on ld[0] (0 -> 1) triggers capture (2 pre + 1 trigger = 3 samples)
        assert!(!ila.push_sample(&mk(4, 0b0101)));
        assert!(!ila.push_sample(&mk(5, 0b0111)));
        // 5th sample completes sample_depth = 5
        assert!(ila.push_sample(&mk(6, 0b1001)));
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
