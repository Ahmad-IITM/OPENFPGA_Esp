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

export type DiagnosticSeverity = "error" | "warning" | "info";

export interface DiagnosticItem {
  severity: DiagnosticSeverity;
  message: string;
  file_path?: string | null;
  line?: number | null;
  column?: number | null;
  code?: string | null;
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

export interface NetDelayEstimate {
  net_name: string;
  lut_levels: number;
  carry_stages: number;
  delay_ticks: number;
  delay_ns: number;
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
  net_delays?: NetDelayEstimate[];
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

export type WaveRadix = "Bin" | "Hex" | "Dec" | "Unsigned";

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

export const MAX_ILA_SAMPLES = 1024;

export type AnalyzerMode = "VLA" | "HLA";

export type IlaCaptureMode = "Basic" | "Immediate";

export type IlaTriggerCondition =
  | "RisingEdge"
  | "FallingEdge"
  | "AnyEdge"
  | { Equals: number }
  | { NotEquals: number }
  | { GreaterOrEqual: number }
  | { LessOrEqual: number }
  | { MaskMatch: { mask: number; value: number } };

export interface IlaConfig {
  probe_signals: string[];
  trigger_signal: string;
  condition: IlaTriggerCondition;
  sample_depth: number;
  pre_trigger_samples: number;
  capture_mode?: IlaCaptureMode;
}

export type IlaStatus = "Idle" | "Armed" | "Triggered";

export type ForceRadix = "Bin" | "Hex" | "Dec" | "Unsigned";

export type ForceSpec =
  | {
      type: "Constant";
      value: string;
      radix: ForceRadix;
      start_time: number | null;
      duration: number | null;
    }
  | {
      type: "Clock";
      period: number;
      duty_pct: number;
      initial_level: number;
      phase_delay: number;
      stop_time: number | null;
    }
  | {
      type: "Pulse";
      initial_level: number;
      pulse_level: number;
      start_time: number;
      width: number;
    }
  | {
      type: "Pattern";
      values: string[];
      step_period: number;
      repeat: boolean;
    };

export interface SignalForce {
  signal: string;
  width: number;
  spec: ForceSpec;
}

export interface SimulationConfig {
  timescale: string;
  default_period: number;
  duration: number;
  forces: SignalForce[];
}

export interface ProjectManifest {
  name: string;
  part: string;
  top_module: string;
  top_tb: string;
  design_sources: string[];
  sim_sources: string[];
  constraints: string[];
}

export interface ProjectState {
  project_dir: string;
  manifest: ProjectManifest;
  files: Record<string, string>;
}

export interface RecentProject {
  name: string;
  project_dir: string;
  opened_at: string;
}

export type TargetMode = "esp32_hil" | "virtual_board" | "real_fpga";

export interface FpgaDeviceInfo {
  index: number;
  cable: string;
  family: string;
  device: string;
  idcode: string;
}

export interface FpgaDetectResult {
  devices: FpgaDeviceInfo[];
  raw_log: string;
}

export interface PioStatus {
  installed: boolean;
  path: string | null;
  version: string | null;
  is_isolated: boolean;
  existing_system_pio: string | null;
  existing_user_pio_dir: boolean;
  detected_pythons: string[];
}

export interface ArmToolchainStatus {
  arm_gcc_installed: boolean;
  arm_gcc_path: string | null;
  arm_objcopy_path: string | null;
  arm_gcc_version: string | null;
  pyocd_installed: boolean;
  pyocd_path: string | null;
  pyocd_version: string | null;
  mcxa156_pack_installed: boolean;
  custom_arm_bin_dir: string | null;
}

export type EspModelId = "esp32-s3-devkitc-1" | "esp32-s2-devkitm-1" | "frdm_mcxa156";
export type EspModelHint = "Esp32S3DevKit" | "Esp32S2DevKit" | "FrdmMcxa156" | "Auto";

export interface DetectedSerialPort {
  port_name: string;
  description: string;
  vid: string | null;
  pid: string | null;
  is_esp32: boolean;
  detected_esp_model: EspModelHint | null;
}

export type LayoutPreset =
  | "default"
  | "simulation"
  | "rtl_analysis"
  | "hardware_debug";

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

export const DEFAULT_XDC = `# ==============================================================================
# OpenFPGA-ESP Virtual Z7-20 <-> ESP32-S3 N16R8 Pinout Reference
# ==============================================================================
# SYSCLK: H16 -> GPIO18 | SW0..1: M20->GPIO01, M19->GPIO02
# BTN0..3: D19->GPIO04, D20->GPIO05, L20->GPIO06, L19->GPIO07
# LD0..3: R14->GPIO08, P14->GPIO09, N16->GPIO10, M14->GPIO11
# LD4_RGB: N15->GPIO12, G17->GPIO13, L15->GPIO14 | LD5_RGB: M15->GPIO15, L14->GPIO16, G14->GPIO17
# ==============================================================================

# SYSCLK | Z7-20 Pin: H16 | ESP32-S3 GPIO: GPIO18
set_property -dict { PACKAGE_PIN H16 IOSTANDARD LVCMOS33 } [get_ports { sysclk }]
create_clock -add -name sys_clk_pin -period 8.00 -waveform {0 4} [get_ports { sysclk }]

# SW0 | Z7-20 Pin: M20 | ESP32-S3 GPIO: GPIO01 (PhysicalLocked; SW1 left virtual)
set_property -dict { PACKAGE_PIN M20 IOSTANDARD LVCMOS33 } [get_ports { sw[0] }]

# LD0 | Z7-20 Pin: R14 | ESP32-S3 GPIO: GPIO08
set_property -dict { PACKAGE_PIN R14 IOSTANDARD LVCMOS33 } [get_ports { ld[0] }]
# LD1 | Z7-20 Pin: P14 | ESP32-S3 GPIO: GPIO09
set_property -dict { PACKAGE_PIN P14 IOSTANDARD LVCMOS33 } [get_ports { ld[1] }]
# LD2 | Z7-20 Pin: N16 | ESP32-S3 GPIO: GPIO10
set_property -dict { PACKAGE_PIN N16 IOSTANDARD LVCMOS33 } [get_ports { ld[2] }]
# LD3 | Z7-20 Pin: M14 | ESP32-S3 GPIO: GPIO11
set_property -dict { PACKAGE_PIN M14 IOSTANDARD LVCMOS33 } [get_ports { ld[3] }]
# LD4_R | Z7-20 Pin: N15 | ESP32-S3 GPIO: GPIO12
set_property -dict { PACKAGE_PIN N15 IOSTANDARD LVCMOS33 } [get_ports { ld4_r }]
# LD4_G | Z7-20 Pin: G17 | ESP32-S3 GPIO: GPIO13
set_property -dict { PACKAGE_PIN G17 IOSTANDARD LVCMOS33 } [get_ports { ld4_g }]
# LD4_B | Z7-20 Pin: L15 | ESP32-S3 GPIO: GPIO14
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
