export type ToolchainStatus =
  | { Ready: { root_dir: string; yosys_path: string } }
  | "NotInstalled";

export interface ToolchainProgress {
  stage: "Downloading" | "Extracting" | "Verifying" | "Complete";
  bytes_downloaded: number;
  total_bytes: number | null;
  percent: number;
}

export type PinControlMode = "Virtual" | "PhysicalLocked";
export type PinDirection = "Input" | "Output" | "Clock";

export interface ResolvedBinding {
  port_name: string;
  package_pin: string;
  esp32_gpio: number;
  direction: PinDirection;
  virtual_peripheral: string | null;
  control_mode: PinControlMode;
  bit_index: number | null;
}

export interface DrcDiagnostic {
  line: number;
  port_name: string;
  kind: unknown;
}

export interface ClockConstraint {
  name: string;
  port_name: string;
  period_ns: number;
  frequency_mhz: number;
}

export interface DrcReport {
  bindings: ResolvedBinding[];
  auto_telemetry_outputs: Array<{
    port_name: string;
    virtual_peripheral: string | null;
    bit_index: number;
    esp32_gpio: number;
  }>;
  clocks: ClockConstraint[];
  errors: DrcDiagnostic[];
  warnings: DrcDiagnostic[];
}

export interface UtilizationReport {
  lut1: number;
  lut2: number;
  lut3: number;
  lut4: number;
  lut5: number;
  lut6: number;
  total_luts: number;
  ffs: number;
  carry4: number;
  muxf7: number;
  muxf8: number;
  ramb18e1: number;
  ramb36e1: number;
  bram36_equiv: number;
  dsp48e1: number;
  ibuf: number;
  obuf: number;
  lut_pct: number;
  ff_pct: number;
  bram_pct: number;
  dsp_pct: number;
}

export interface CriticalPathNode {
  cell_name: string;
  cell_type: string;
  incremental_delay_ns: number;
  cumulative_delay_ns: number;
}

export interface StaReport {
  target_clock_ns: number;
  target_fmax_mhz: number;
  wns_ns: number;
  tns_ns: number;
  achieved_fmax_mhz: number;
  logic_delay_ns: number;
  routing_delay_ns: number;
  critical_path: CriticalPathNode[];
  utilization: UtilizationReport;
  is_estimated_model: boolean;
}

export interface EspPortInfo {
  port_name: string;
  vid: number | null;
  pid: number | null;
  manufacturer: string | null;
  product: string | null;
  is_esp32_s3: boolean;
  is_usb_uart_bridge: boolean;
  is_recommended: boolean;
}

export interface DeviceTelemetryFrame {
  seq: number;
  outputs_mask: number;
  physical_inputs_mask: number;
  sim_cycles: number;
  status_flags: number;
}

export type NetBit = number | string;

export type RtlDirection = "Input" | "Output" | "InOut";

export interface RtlPort {
  name: string;
  direction: RtlDirection;
  bits: NetBit[];
  width: number;
}

export interface RtlCell {
  name: string;
  cell_type: string;
  port_directions: Record<string, string>;
  connections: Record<string, NetBit[]>;
}

export interface RtlNet {
  name: string;
  bits: NetBit[];
  width: number;
}

export interface RtlGraph {
  module_name: string;
  ports: RtlPort[];
  cells: RtlCell[];
  nets: RtlNet[];
}

export type WaveRadix = "Bin" | "Hex" | "Dec";

export interface WaveSignal {
  id: string;
  name: string;
  width: number;
  radix: WaveRadix;
  transitions: Array<[number, string]>;
}

export interface WaveformData {
  timescale: string;
  end_time: number;
  signals: WaveSignal[];
}

export interface SimulationResult {
  passed: boolean;
  log: string;
  waveform: WaveformData | null;
}

export type IlaTriggerCondition =
  | "RisingEdge"
  | "FallingEdge"
  | { Equals: number }
  | { MaskMatch: { mask: number; value: number } };

export interface IlaConfig {
  probe_signals: string[];
  trigger_signal: string;
  condition: IlaTriggerCondition;
  sample_depth: number;
  pre_trigger_samples: number;
}

export type IlaStatus = "Idle" | "Armed" | "Triggered";

export const DEFAULT_HDL = `module z720_blinky (
    input  logic       sysclk,
    input  logic [1:0] sw,
    input  logic [3:0] btn,
    output logic [3:0] ld,
    output logic       ld4_r,
    output logic       ld4_g,
    output logic       ld4_b
);
    logic [23:0] cnt;

    always_ff @(posedge sysclk) begin
        cnt <= cnt + 24'd1;
    end

    assign ld    = cnt[23:20] | btn;
    assign ld4_r = ~sw[0];
    assign ld4_g = sw[0];
    assign ld4_b = sw[1];
endmodule
`;

export const DEFAULT_XDC = `# Virtual Z7-20 Clock (125 MHz / 8.00 ns)
set_property -dict { PACKAGE_PIN H16 IOSTANDARD LVCMOS33 } [get_ports { sysclk }]
create_clock -add -name sys_clk_pin -period 8.00 -waveform {0 4} [get_ports { sysclk }]

# Switches (SW0 bound physically -> PhysicalLocked; SW1 left virtual)
set_property -dict { PACKAGE_PIN M20 IOSTANDARD LVCMOS33 } [get_ports { sw[0] }]

# Green LEDs (LD0-LD3) & RGB LED 4
set_property -dict { PACKAGE_PIN R14 IOSTANDARD LVCMOS33 } [get_ports { ld[0] }]
set_property -dict { PACKAGE_PIN P14 IOSTANDARD LVCMOS33 } [get_ports { ld[1] }]
set_property -dict { PACKAGE_PIN N16 IOSTANDARD LVCMOS33 } [get_ports { ld[2] }]
set_property -dict { PACKAGE_PIN M14 IOSTANDARD LVCMOS33 } [get_ports { ld[3] }]
set_property -dict { PACKAGE_PIN N15 IOSTANDARD LVCMOS33 } [get_ports { ld4_r }]
set_property -dict { PACKAGE_PIN G17 IOSTANDARD LVCMOS33 } [get_ports { ld4_g }]
set_property -dict { PACKAGE_PIN L15 IOSTANDARD LVCMOS33 } [get_ports { ld4_b }]
`;

export const DEFAULT_TB = `\`timescale 1ns/1ps

module tb_z720_blinky;
    logic       sysclk = 0;
    logic [1:0] sw     = 2'b00;
    logic [3:0] btn    = 4'b0000;
    logic [3:0] ld;
    logic       ld4_r, ld4_g, ld4_b;

    z720_blinky dut (
        .sysclk(sysclk),
        .sw(sw),
        .btn(btn),
        .ld(ld),
        .ld4_r(ld4_r),
        .ld4_g(ld4_g),
        .ld4_b(ld4_b)
    );

    always #4 sysclk = ~sysclk; // 125 MHz

    initial begin
        $dumpfile("dump.vcd");
        $dumpvars(0, tb_z720_blinky);

        #20;
        sw = 2'b01;
        btn = 4'b0010;
        #20;
        $display("[TB] t=%0t sw=%b btn=%b ld=%b rgb=%b%b%b", $time, sw, btn, ld, ld4_r, ld4_g, ld4_b);

        sw = 2'b10;
        btn = 4'b1100;
        #20;
        $display("[TB] t=%0t sw=%b btn=%b ld=%b rgb=%b%b%b", $time, sw, btn, ld, ld4_r, ld4_g, ld4_b);

        $display("[TB] Simulation complete.");
        $finish;
    end
endmodule
`;
