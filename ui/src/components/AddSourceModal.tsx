import { useEffect, useMemo, useState } from "react";
import { FileCode, FileText, FlaskConical, Plus, Trash2, X } from "lucide-react";
import type { EspModelId, TargetMode } from "../types";

export type SourceCategory = "design" | "sim" | "xdc";
export type HdlLang = "sv" | "v" | "vhd";
export type XdcTargetPreset =
  | "esp32-s3-devkitc-1"
  | "esp32-s2-devkitm-1"
  | "frdm_mcxa156"
  | "real_fpga";

interface PortDef {
  id: number;
  name: string;
  direction: "input" | "output" | "inout";
  isBus: boolean;
  msb: number;
  lsb: number;
}

interface AddSourceModalProps {
  open: boolean;
  busy: boolean;
  error: string | null;
  defaultEspModel: EspModelId;
  defaultTargetMode: TargetMode;
  onClose: () => void;
  onCreateFile: (category: SourceCategory, relPath: string, content: string) => void;
}

function generateTemplate(
  category: SourceCategory,
  lang: HdlLang,
  moduleName: string,
  ports: PortDef[],
  xdcTarget: XdcTargetPreset
): string {
  const cleanName = moduleName.trim() || "my_module";

  if (category === "xdc") {
    if (xdcTarget === "real_fpga") {
      return `# ==============================================================================
# OpenFPGA-ESP Real FPGA Custom Constraints (${cleanName}.xdc)
# ==============================================================================
# Switch Target Mode in the top bar to "Real FPGA (JTAG)" to validate any
# vendor package pins (Basys 3, Arty A7, PYNQ-Z1/Z2, Tang Nano, etc.).
# ==============================================================================

# set_property BITSTREAM.GENERAL.COMPRESS TRUE [current_design]

# Example 100 MHz Clock (e.g. Basys 3 W5 / Arty A7 E3)
# set_property -dict { PACKAGE_PIN W5 IOSTANDARD LVCMOS33 } [get_ports { sysclk }];
# create_clock -add -name sys_clk_pin -period 10.00 -waveform {0 5} [get_ports { sysclk }];

# Example LED & Switch
# set_property -dict { PACKAGE_PIN U16 IOSTANDARD LVCMOS33 } [get_ports { ld[0] }];
# set_property -dict { PACKAGE_PIN V17 IOSTANDARD LVCMOS33 } [get_ports { sw[0] }];
`;
    }

    if (xdcTarget === "frdm_mcxa156") {
      return `# ==============================================================================
# OpenFPGA-ESP Virtual Z7-20 <-> NXP FRDM-MCXA156 (MCXA156VLL) Pinout Reference
# Design: ${cleanName}.xdc
# ==============================================================================
# Uncomment ONLY the constraints your design uses.
# SWD (P0_0/P0_1) and LPUART0 MCU-Link VCOM (P0_2/P0_3) are reserved & excluded.
#
# Control | Z7-20 Pin | FRDM Pin | Direction | Notes
# --------+-----------+----------+-----------+----------------------------------
# sysclk  | H16       | P3_1     | Clock     | Optional clock/tick indicator output
# set_property -dict { PACKAGE_PIN H16 IOSTANDARD LVCMOS33 } [get_ports { sysclk }];
# create_clock -add -name sys_clk_pin -period 8.00 -waveform {0 4} [get_ports { sysclk }];
# sw[0]   | M20       | P1_8     | Input     | Arduino D0 / GPIO input
# set_property -dict { PACKAGE_PIN M20 IOSTANDARD LVCMOS33 } [get_ports { sw[0] }];
# sw[1]   | M19       | P1_9     | Input     | Arduino D1 / GPIO input
# set_property -dict { PACKAGE_PIN M19 IOSTANDARD LVCMOS33 } [get_ports { sw[1] }];
# btn[0]  | D19       | P1_7     | Input     | On-board SW2 push button (active-low normalized)
# set_property -dict { PACKAGE_PIN D19 IOSTANDARD LVCMOS33 } [get_ports { btn[0] }];
# btn[1]  | D20       | P3_29    | Input     | On-board SW3 push button (active-low normalized)
# set_property -dict { PACKAGE_PIN D20 IOSTANDARD LVCMOS33 } [get_ports { btn[1] }];
# btn[2]  | L20       | P1_4     | Input     | GPIO input
# set_property -dict { PACKAGE_PIN L20 IOSTANDARD LVCMOS33 } [get_ports { btn[2] }];
# btn[3]  | L19       | P1_5     | Input     | GPIO input
# set_property -dict { PACKAGE_PIN L19 IOSTANDARD LVCMOS33 } [get_ports { btn[3] }];
# ld[0]   | R14       | P2_0     | Output    | GPIO output
# set_property -dict { PACKAGE_PIN R14 IOSTANDARD LVCMOS33 } [get_ports { ld[0] }];
# ld[1]   | P14       | P2_1     | Output    | GPIO output
# set_property -dict { PACKAGE_PIN P14 IOSTANDARD LVCMOS33 } [get_ports { ld[1] }];
# ld[2]   | N16       | P2_2     | Output    | GPIO output
# set_property -dict { PACKAGE_PIN N16 IOSTANDARD LVCMOS33 } [get_ports { ld[2] }];
# ld[3]   | M14       | P2_3     | Output    | GPIO output
# set_property -dict { PACKAGE_PIN M14 IOSTANDARD LVCMOS33 } [get_ports { ld[3] }];
# ld4_r   | N15       | P3_12    | Output    | On-board RGB LED Red (active-low normalized)
# set_property -dict { PACKAGE_PIN N15 IOSTANDARD LVCMOS33 } [get_ports { ld4_r }];
# ld4_g   | G17       | P3_13    | Output    | On-board RGB LED Green (active-low normalized)
# set_property -dict { PACKAGE_PIN G17 IOSTANDARD LVCMOS33 } [get_ports { ld4_g }];
# ld4_b   | L15       | P3_0     | Output    | On-board RGB LED Blue (active-low normalized)
# set_property -dict { PACKAGE_PIN L15 IOSTANDARD LVCMOS33 } [get_ports { ld4_b }];
# ld5_r   | M15       | P2_4     | Output    | GPIO output
# set_property -dict { PACKAGE_PIN M15 IOSTANDARD LVCMOS33 } [get_ports { ld5_r }];
# ld5_g   | L14       | P2_5     | Output    | GPIO output
# set_property -dict { PACKAGE_PIN L14 IOSTANDARD LVCMOS33 } [get_ports { ld5_g }];
# ld5_b   | G14       | P2_6     | Output    | GPIO output
# set_property -dict { PACKAGE_PIN G14 IOSTANDARD LVCMOS33 } [get_ports { ld5_b }];
# ja[0]   | Y18       | P2_12    | Output    | Pmod JA0 output
# set_property -dict { PACKAGE_PIN Y18 IOSTANDARD LVCMOS33 } [get_ports { ja[0] }];
# ja[1]   | Y19       | P2_13    | Output    | Pmod JA1 output
# set_property -dict { PACKAGE_PIN Y19 IOSTANDARD LVCMOS33 } [get_ports { ja[1] }];
# ja[2]   | Y16       | P2_16    | Output    | Pmod JA2 output
# set_property -dict { PACKAGE_PIN Y16 IOSTANDARD LVCMOS33 } [get_ports { ja[2] }];
# ja[3]   | Y17       | P2_17    | Output    | Pmod JA3 output
# set_property -dict { PACKAGE_PIN Y17 IOSTANDARD LVCMOS33 } [get_ports { ja[3] }];
# jb[0]   | W14       | P3_14    | Output    | Pmod JB0 output
# set_property -dict { PACKAGE_PIN W14 IOSTANDARD LVCMOS33 } [get_ports { jb[0] }];
# jb[1]   | Y14       | P3_15    | Output    | Pmod JB1 output
# set_property -dict { PACKAGE_PIN Y14 IOSTANDARD LVCMOS33 } [get_ports { jb[1] }];
`;
    }

    const chipLabel =
      xdcTarget === "esp32-s2-devkitm-1"
        ? "ESP32-S2 DevKit (esp32-s2-devkitm-1)"
        : "ESP32-S3 N16R8 (esp32-s3-devkitc-1)";
    const chipShort =
      xdcTarget === "esp32-s2-devkitm-1" ? "ESP32-S2" : "ESP32-S3";

    return `# ==============================================================================
# OpenFPGA-ESP Virtual Z7-20 <-> ${chipLabel} Pinout Reference
# ==============================================================================
# Control  | Z7-20 Pin | ${chipShort} GPIO | Direction | Notes
# ---------+-----------+---------------+-----------+----------------------------
# SYSCLK   | H16       | GPIO18        | Clock     | 125 MHz / 8.00 ns
# SW0      | M20       | GPIO01        | Input     | PhysicalLocked when bound
# SW1      | M19       | GPIO02        | Input     | PhysicalLocked when bound
# BTN0     | D19       | GPIO04        | Input     | PhysicalLocked when bound
# BTN1     | D20       | GPIO05        | Input     | PhysicalLocked when bound
# BTN2     | L20       | GPIO06        | Input     | PhysicalLocked when bound
# BTN3     | L19       | GPIO07        | Input     | PhysicalLocked when bound
# LD0      | R14       | GPIO08        | Output    | Green LED 0
# LD1      | P14       | GPIO09        | Output    | Green LED 1
# LD2      | N16       | GPIO10        | Output    | Green LED 2
# LD3      | M14       | GPIO11        | Output    | Green LED 3
# LD4_R    | N15       | GPIO12        | Output    | RGB LED 4 Red
# LD4_G    | G17       | GPIO13        | Output    | RGB LED 4 Green
# LD4_B    | L15       | GPIO14        | Output    | RGB LED 4 Blue
# LD5_R    | M15       | GPIO15        | Output    | RGB LED 5 Red
# LD5_G    | L14       | GPIO16        | Output    | RGB LED 5 Green
# LD5_B    | G14       | GPIO17        | Output    | RGB LED 5 Blue
# JA0..3   | Y18/Y19/Y16/Y17 | GPIO21,38..40 | Output | Extra Pmod JA[0..3]
# JB0..1   | W14/Y14   | GPIO41..42    | Output    | Extra Pmod JB[0..1]
# ==============================================================================

# SYSCLK | Z7-20 Pin: H16 | ${chipShort} GPIO: GPIO18
# set_property -dict { PACKAGE_PIN H16 IOSTANDARD LVCMOS33 } [get_ports { sysclk }];
# create_clock -add -name sys_clk_pin -period 8.00 -waveform {0 4} [get_ports { sysclk }];

# SW0 | Z7-20 Pin: M20 | ${chipShort} GPIO: GPIO01
# set_property -dict { PACKAGE_PIN M20 IOSTANDARD LVCMOS33 } [get_ports { sw[0] }];
# SW1 | Z7-20 Pin: M19 | ${chipShort} GPIO: GPIO02
# set_property -dict { PACKAGE_PIN M19 IOSTANDARD LVCMOS33 } [get_ports { sw[1] }];

# BTN0 | Z7-20 Pin: D19 | ${chipShort} GPIO: GPIO04
# set_property -dict { PACKAGE_PIN D19 IOSTANDARD LVCMOS33 } [get_ports { btn[0] }];
# BTN1 | Z7-20 Pin: D20 | ${chipShort} GPIO: GPIO05
# set_property -dict { PACKAGE_PIN D20 IOSTANDARD LVCMOS33 } [get_ports { btn[1] }];
# BTN2 | Z7-20 Pin: L20 | ${chipShort} GPIO: GPIO06
# set_property -dict { PACKAGE_PIN L20 IOSTANDARD LVCMOS33 } [get_ports { btn[2] }];
# BTN3 | Z7-20 Pin: L19 | ${chipShort} GPIO: GPIO07
# set_property -dict { PACKAGE_PIN L19 IOSTANDARD LVCMOS33 } [get_ports { btn[3] }];

# LD0 | Z7-20 Pin: R14 | ${chipShort} GPIO: GPIO08
# set_property -dict { PACKAGE_PIN R14 IOSTANDARD LVCMOS33 } [get_ports { ld[0] }];
# LD1 | Z7-20 Pin: P14 | ${chipShort} GPIO: GPIO09
# set_property -dict { PACKAGE_PIN P14 IOSTANDARD LVCMOS33 } [get_ports { ld[1] }];
# LD2 | Z7-20 Pin: N16 | ${chipShort} GPIO: GPIO10
# set_property -dict { PACKAGE_PIN N16 IOSTANDARD LVCMOS33 } [get_ports { ld[2] }];
# LD3 | Z7-20 Pin: M14 | ${chipShort} GPIO: GPIO11
# set_property -dict { PACKAGE_PIN M14 IOSTANDARD LVCMOS33 } [get_ports { ld[3] }];

# LD4_R | Z7-20 Pin: N15 | ${chipShort} GPIO: GPIO12
# set_property -dict { PACKAGE_PIN N15 IOSTANDARD LVCMOS33 } [get_ports { ld4_r }];
# LD4_G | Z7-20 Pin: G17 | ${chipShort} GPIO: GPIO13
# set_property -dict { PACKAGE_PIN G17 IOSTANDARD LVCMOS33 } [get_ports { ld4_g }];
# LD4_B | Z7-20 Pin: L15 | ${chipShort} GPIO: GPIO14
# set_property -dict { PACKAGE_PIN L15 IOSTANDARD LVCMOS33 } [get_ports { ld4_b }];
# LD5_R | Z7-20 Pin: M15 | ${chipShort} GPIO: GPIO15 | Role: RGB LED 5 Red (optional)
# set_property -dict { PACKAGE_PIN M15 IOSTANDARD LVCMOS33 } [get_ports { ld5_r }];
# LD5_G | Z7-20 Pin: L14 | ${chipShort} GPIO: GPIO16 | Role: RGB LED 5 Green (optional)
# set_property -dict { PACKAGE_PIN L14 IOSTANDARD LVCMOS33 } [get_ports { ld5_g }];
# LD5_B | Z7-20 Pin: G14 | ${chipShort} GPIO: GPIO17 | Role: RGB LED 5 Blue (optional)
# set_property -dict { PACKAGE_PIN G14 IOSTANDARD LVCMOS33 } [get_ports { ld5_b }];

# Extra Pmod Header Pins (non-multimedia; HDMI/Audio/Ethernet/USB/SD excluded)
# JA0 | Z7-20 Pin: Y18 | ${chipShort} GPIO: GPIO21 | Role: Extra Pmod JA0
# set_property -dict { PACKAGE_PIN Y18 IOSTANDARD LVCMOS33 } [get_ports { ja[0] }];
# JA1 | Z7-20 Pin: Y19 | ${chipShort} GPIO: GPIO38 | Role: Extra Pmod JA1
# set_property -dict { PACKAGE_PIN Y19 IOSTANDARD LVCMOS33 } [get_ports { ja[1] }];
# JA2 | Z7-20 Pin: Y16 | ${chipShort} GPIO: GPIO39 | Role: Extra Pmod JA2
# set_property -dict { PACKAGE_PIN Y16 IOSTANDARD LVCMOS33 } [get_ports { ja[2] }];
# JA3 | Z7-20 Pin: Y17 | ${chipShort} GPIO: GPIO40 | Role: Extra Pmod JA3
# set_property -dict { PACKAGE_PIN Y17 IOSTANDARD LVCMOS33 } [get_ports { ja[3] }];
# JB0 | Z7-20 Pin: W14 | ${chipShort} GPIO: GPIO41 | Role: Extra Pmod JB0
# set_property -dict { PACKAGE_PIN W14 IOSTANDARD LVCMOS33 } [get_ports { jb[0] }];
# JB1 | Z7-20 Pin: Y14 | ${chipShort} GPIO: GPIO42 | Role: Extra Pmod JB1
# set_property -dict { PACKAGE_PIN Y14 IOSTANDARD LVCMOS33 } [get_ports { jb[1] }];
`;
  }

  if (category === "sim") {
    if (lang === "vhd") {
      return `library ieee;
use ieee.std_logic_1164.all;

entity ${cleanName} is
end entity;

architecture sim of ${cleanName} is
    signal clk : std_logic := '0';
begin
    clk <= not clk after 4 ns;

    process
    begin
        wait for 40 ns;
        wait;
    end process;
end architecture;
`;
    }
    return `\`timescale 1ns/1ps

module ${cleanName};
    reg clk = 0;

    always #4 clk = ~clk; // 125 MHz

    initial begin
        $dumpfile("dump.vcd");
        $dumpvars(0, ${cleanName});

        #40;
        $display("[TB] ${cleanName} finished at t=%0t", $time);
        $finish;
    end
endmodule
`;
  }

  // Design source
  const validPorts = ports.filter((p) => p.name.trim().length > 0);
  if (lang === "vhd") {
    const portLines = validPorts.map((p, idx) => {
      const dir =
        p.direction === "input"
          ? "in "
          : p.direction === "output"
            ? "out"
            : "inout";
      const ty = p.isBus
        ? `std_logic_vector(${p.msb} downto ${p.lsb})`
        : "std_logic";
      const semi = idx < validPorts.length - 1 ? ";" : "";
      return `        ${p.name.padEnd(10)} : ${dir} ${ty}${semi}`;
    });

    const portBlock =
      portLines.length > 0
        ? `    port (\n${portLines.join("\n")}\n    );\n`
        : "";

    return `library ieee;
use ieee.std_logic_1164.all;
use ieee.numeric_std.all;

entity ${cleanName} is
${portBlock}end entity;

architecture rtl of ${cleanName} is
begin

end architecture;
`;
  }

  const netKeyword = lang === "sv" ? "logic" : "wire ";
  const portLines = validPorts.map((p, idx) => {
    const range = p.isBus ? `[${p.msb}:${p.lsb}] ` : "";
    const comma = idx < validPorts.length - 1 ? "," : "";
    return `    ${p.direction.padEnd(6)} ${netKeyword} ${range}${p.name}${comma}`;
  });

  const portHeader =
    portLines.length > 0 ? ` (\n${portLines.join("\n")}\n)` : " ()";

  return `module ${cleanName}${portHeader};

endmodule
`;
}

export function AddSourceModal({
  open,
  busy,
  error,
  defaultEspModel,
  defaultTargetMode,
  onClose,
  onCreateFile,
}: AddSourceModalProps) {
  const [step, setStep] = useState<1 | 2>(1);
  const [category, setCategory] = useState<SourceCategory>("design");
  const [lang, setLang] = useState<HdlLang>("sv");
  const [moduleName, setModuleName] = useState("my_counter");
  const [xdcTarget, setXdcTarget] = useState<XdcTargetPreset>(
    defaultTargetMode === "real_fpga" ? "real_fpga" : defaultEspModel
  );

  useEffect(() => {
    if (open) {
      setXdcTarget(
        defaultTargetMode === "real_fpga" ? "real_fpga" : defaultEspModel
      );
    }
  }, [open, defaultEspModel, defaultTargetMode]);

  const [nextPortId, setNextPortId] = useState(4);
  const [ports, setPorts] = useState<PortDef[]>([
    { id: 1, name: "clk", direction: "input", isBus: false, msb: 0, lsb: 0 },
    { id: 2, name: "rst_n", direction: "input", isBus: false, msb: 0, lsb: 0 },
    { id: 3, name: "led", direction: "output", isBus: true, msb: 3, lsb: 0 },
  ]);

  const ext = category === "xdc" ? "xdc" : lang;
  const folder =
    category === "design" ? "rtl" : category === "sim" ? "sim" : "xdc";
  const relPath = `${folder}/${moduleName.trim() || "untitled"}.${ext}`;

  const preview = useMemo(
    () => generateTemplate(category, lang, moduleName, ports, xdcTarget),
    [category, lang, moduleName, ports, xdcTarget]
  );

  if (!open) return null;

  const addPort = (preset?: Partial<PortDef>) => {
    const id = nextPortId;
    setNextPortId(id + 1);
    setPorts((prev) => [
      ...prev,
      {
        id,
        name: preset?.name ?? `sig_${id}`,
        direction: preset?.direction ?? "input",
        isBus: preset?.isBus ?? false,
        msb: preset?.msb ?? 3,
        lsb: preset?.lsb ?? 0,
      },
    ]);
  };

  const updatePort = (id: number, patch: Partial<PortDef>) => {
    setPorts((prev) => prev.map((p) => (p.id === id ? { ...p, ...patch } : p)));
  };

  const removePort = (id: number) => {
    setPorts((prev) => prev.filter((p) => p.id !== id));
  };

  const handleFinish = () => {
    onCreateFile(category, relPath, preview);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4">
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col rounded border border-[#C8CDD2] bg-white shadow-lg">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#C8CDD2] bg-[#E6E8EB] px-4 py-2.5">
          <div>
            <h2 className="text-[13px] font-semibold text-[#1E1E1E]">
              Add Sources &amp; Define Module — Step {step} of{" "}
              {category === "design" ? 2 : 1}
            </h2>
            <p className="font-mono text-[10px] text-[#5A626A]">
              Target path: {relPath}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-[#5A626A] hover:bg-[#D0D7DE] hover:text-[#1E1E1E]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
          {step === 1 && (
            <>
              <div className="space-y-1.5">
                <label className="block text-[12px] font-semibold text-[#1E1E1E]">
                  1. Source Category
                </label>
                <div className="grid grid-cols-3 gap-2.5">
                  {[
                    {
                      id: "design" as const,
                      title: "Design Source",
                      desc: "RTL module (rtl/)",
                      icon: FileCode,
                    },
                    {
                      id: "sim" as const,
                      title: "Simulation Source",
                      desc: "Testbench (sim/)",
                      icon: FlaskConical,
                    },
                    {
                      id: "xdc" as const,
                      title: "Constraint File",
                      desc: "XDC pins/clocks (xdc/)",
                      icon: FileText,
                    },
                  ].map(({ id, title, desc, icon: Icon }) => {
                    const active = category === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => {
                          setCategory(id);
                          if (id === "sim" && !moduleName.startsWith("tb_")) {
                            setModuleName(`tb_${moduleName}`);
                          }
                        }}
                        className={`flex flex-col items-start gap-1 rounded border p-2.5 text-left transition ${
                          active
                            ? "border-[#0066B8] bg-[#DCEBF7]/60"
                            : "border-[#C8CDD2] bg-white hover:bg-[#F8F9FA]"
                        }`}
                      >
                        <Icon
                          className={`h-4 w-4 ${
                            active ? "text-[#0066B8]" : "text-[#5A626A]"
                          }`}
                        />
                        <span className="text-[12px] font-semibold text-[#1E1E1E]">
                          {title}
                        </span>
                        <span className="font-mono text-[10px] text-[#5A626A]">
                          {desc}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="block text-[12px] font-medium text-[#1E1E1E]">
                    {category === "xdc"
                      ? "Constraint File Name"
                      : lang === "vhd"
                        ? "Entity & File Name"
                        : "Module & File Name"}
                  </label>
                  <input
                    type="text"
                    value={moduleName}
                    onChange={(e) => setModuleName(e.target.value)}
                    className="w-full rounded border border-[#C8CDD2] bg-white px-2.5 py-1.5 font-mono text-[12px] text-[#1E1E1E] focus:border-[#0066B8] focus:outline-none"
                  />
                </div>

                {category !== "xdc" ? (
                  <div className="space-y-1">
                    <label className="block text-[12px] font-medium text-[#1E1E1E]">
                      HDL Language
                    </label>
                    <select
                      value={lang}
                      onChange={(e) => setLang(e.target.value as HdlLang)}
                      className="w-full rounded border border-[#C8CDD2] bg-white px-2 py-1.5 text-[12px] text-[#1E1E1E] focus:border-[#0066B8] focus:outline-none"
                    >
                      <option value="sv">SystemVerilog (.sv)</option>
                      <option value="v">Verilog (.v)</option>
                      <option value="vhd">VHDL (.vhd)</option>
                    </select>
                  </div>
                ) : (
                  <div className="space-y-1">
                    <label className="block text-[12px] font-medium text-[#1E1E1E]">
                      Target Board / Pinout Template
                    </label>
                    <select
                      value={xdcTarget}
                      onChange={(e) =>
                        setXdcTarget(e.target.value as XdcTargetPreset)
                      }
                      className="w-full rounded border border-[#C8CDD2] bg-white px-2 py-1.5 text-[12px] text-[#1E1E1E] focus:border-[#0066B8] focus:outline-none"
                    >
                      <option value="esp32-s3-devkitc-1">
                        ESP32-S3 DevKit (Virtual Z7-20)
                      </option>
                      <option value="esp32-s2-devkitm-1">
                        ESP32-S2 DevKit (Virtual Z7-20)
                      </option>
                      <option value="frdm_mcxa156">
                        NXP FRDM-MCXA156 (Z7-20 Pins + Port/Pin Comments)
                      </option>
                      <option value="real_fpga">Real FPGA (Custom Pins)</option>
                    </select>
                  </div>
                )}
              </div>

              {category !== "design" && (
                <div className="space-y-1">
                  <div className="text-[11px] font-semibold text-[#5A626A]">
                    Generated Template Preview
                  </div>
                  <pre className="max-h-48 overflow-auto rounded border border-[#C8CDD2] bg-[#F8F9FA] p-2.5 font-mono text-[11px] text-[#1E1E1E]">
                    {preview}
                  </pre>
                </div>
              )}
            </>
          )}

          {step === 2 && category === "design" && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[12px] font-semibold text-[#1E1E1E]">
                  Define Module Ports ({moduleName}.{lang})
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      addPort({ name: "clk", direction: "input", isBus: false })
                    }
                    className="rounded border border-[#C8CDD2] bg-[#F8F9FA] px-2 py-0.5 text-[11px] text-[#1E1E1E] hover:bg-[#E6E8EB]"
                  >
                    + clk
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      addPort({
                        name: "rst_n",
                        direction: "input",
                        isBus: false,
                      })
                    }
                    className="rounded border border-[#C8CDD2] bg-[#F8F9FA] px-2 py-0.5 text-[11px] text-[#1E1E1E] hover:bg-[#E6E8EB]"
                  >
                    + rst_n
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      addPort({
                        name: "bus_out",
                        direction: "output",
                        isBus: true,
                        msb: 3,
                        lsb: 0,
                      })
                    }
                    className="rounded border border-[#C8CDD2] bg-[#F8F9FA] px-2 py-0.5 text-[11px] text-[#1E1E1E] hover:bg-[#E6E8EB]"
                  >
                    + 4-bit bus
                  </button>
                  <button
                    type="button"
                    onClick={() => addPort()}
                    className="flex items-center gap-1 rounded border border-[#0066B8] bg-[#DCEBF7] px-2 py-0.5 text-[11px] font-medium text-[#0066B8] hover:bg-[#C6E0F5]"
                  >
                    <Plus className="h-3 w-3" />
                    Add Port
                  </button>
                </div>
              </div>

              {/* Port Table */}
              <div className="max-h-48 overflow-y-auto rounded border border-[#C8CDD2]">
                <table className="w-full border-collapse text-left text-[11px]">
                  <thead className="border-b border-[#C8CDD2] bg-[#E6E8EB] text-[#1E1E1E]">
                    <tr>
                      <th className="px-2 py-1">Port Name</th>
                      <th className="px-2 py-1">Direction</th>
                      <th className="px-2 py-1 text-center">Bus</th>
                      <th className="px-2 py-1">MSB</th>
                      <th className="px-2 py-1">LSB</th>
                      <th className="w-8 px-2 py-1" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E6E8EB]">
                    {ports.map((p) => (
                      <tr key={p.id}>
                        <td className="px-2 py-1">
                          <input
                            type="text"
                            value={p.name}
                            onChange={(e) =>
                              updatePort(p.id, { name: e.target.value })
                            }
                            className="w-full rounded border border-[#C8CDD2] px-1.5 py-0.5 font-mono text-[11px]"
                          />
                        </td>
                        <td className="px-2 py-1">
                          <select
                            value={p.direction}
                            onChange={(e) =>
                              updatePort(p.id, {
                                direction: e.target.value as
                                  | "input"
                                  | "output"
                                  | "inout",
                              })
                            }
                            className="rounded border border-[#C8CDD2] bg-white px-1.5 py-0.5 text-[11px]"
                          >
                            <option value="input">input</option>
                            <option value="output">output</option>
                            <option value="inout">inout</option>
                          </select>
                        </td>
                        <td className="px-2 py-1 text-center">
                          <input
                            type="checkbox"
                            checked={p.isBus}
                            onChange={(e) =>
                              updatePort(p.id, { isBus: e.target.checked })
                            }
                            className="accent-[#0066B8]"
                          />
                        </td>
                        <td className="px-2 py-1">
                          <input
                            type="number"
                            min={0}
                            disabled={!p.isBus}
                            value={p.msb}
                            onChange={(e) =>
                              updatePort(p.id, { msb: Number(e.target.value) })
                            }
                            className="w-14 rounded border border-[#C8CDD2] px-1.5 py-0.5 font-mono text-[11px] disabled:bg-[#F5F6F7]"
                          />
                        </td>
                        <td className="px-2 py-1">
                          <input
                            type="number"
                            min={0}
                            disabled={!p.isBus}
                            value={p.lsb}
                            onChange={(e) =>
                              updatePort(p.id, { lsb: Number(e.target.value) })
                            }
                            className="w-14 rounded border border-[#C8CDD2] px-1.5 py-0.5 font-mono text-[11px] disabled:bg-[#F5F6F7]"
                          />
                        </td>
                        <td className="px-2 py-1 text-center">
                          <button
                            type="button"
                            onClick={() => removePort(p.id)}
                            className="rounded p-0.5 text-[#5A626A] hover:bg-[#FDECEA] hover:text-[#C42B1C]"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="space-y-1">
                <div className="text-[11px] font-semibold text-[#5A626A]">
                  Live Template Preview
                </div>
                <pre className="max-h-40 overflow-auto rounded border border-[#C8CDD2] bg-[#F8F9FA] p-2.5 font-mono text-[11px] text-[#1E1E1E]">
                  {preview}
                </pre>
              </div>
            </>
          )}

          {error && (
            <div className="rounded border border-[#C42B1C]/40 bg-[#FDECEA] p-2.5 font-mono text-[11px] text-[#C42B1C]">
              {error}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-[#C8CDD2] bg-[#F5F6F7] px-4 py-2.5">
          <div>
            {step === 2 && (
              <button
                type="button"
                onClick={() => setStep(1)}
                className="rounded border border-[#C8CDD2] bg-white px-3 py-1 text-[12px] font-medium text-[#1E1E1E] hover:bg-[#E6E8EB]"
              >
                Back
              </button>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded border border-[#C8CDD2] bg-white px-3 py-1 text-[12px] font-medium text-[#1E1E1E] hover:bg-[#E6E8EB]"
            >
              Cancel
            </button>
            {step === 1 && category === "design" ? (
              <button
                type="button"
                disabled={!moduleName.trim()}
                onClick={() => setStep(2)}
                className="rounded border border-[#0066B8] bg-[#0066B8] px-3.5 py-1 text-[12px] font-medium text-white hover:bg-[#005599] disabled:opacity-50"
              >
                Next: Define Module
              </button>
            ) : (
              <button
                type="button"
                disabled={busy || !moduleName.trim()}
                onClick={handleFinish}
                className="rounded border border-[#0066B8] bg-[#0066B8] px-3.5 py-1 text-[12px] font-medium text-white hover:bg-[#005599] disabled:opacity-50"
              >
                {busy ? "Adding..." : "Finish"}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
