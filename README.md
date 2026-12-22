# OpenFPGA-ESP

[![License: Apache-2.0](https://img.shields.io/badge/License-Apache--2.0-blue.svg)](LICENSE)
[![Verified: NXP FRDM-MCXA156](https://img.shields.io/badge/HIL_Verified-NXP_FRDM--MCXA156-green.svg)](#hardware-in-the-loop-verification-nxp-frdm-mcxa156)
[![Untested on HW: ESP32-S3 / S2](https://img.shields.io/badge/HIL_Untested-ESP32--S3_%7C_S2-yellow.svg)](#supported-hardware-targets)
![Platform: Windows](https://img.shields.io/badge/Platform-Windows-lightgrey.svg)

**An open-source, offline-first Windows desktop EDA and hardware-in-the-loop (HIL) platform that bridges microcontrollers and FPGAs.**

OpenFPGA-ESP gives you a Vivado-style IDE and a **Virtual Z7-20** board. Your RTL is compiled to cycle-accurate **CXXRTL** models that run on a real microcontroller (NXP FRDM-MCXA156, verified; ESP32-S3 / ESP32-S2, not yet verified), so you can test HDL against physical buttons, LEDs and pins without an FPGA. Optional JTAG programming is available if you do have one.

![NXP FRDM-MCXA156 10-cycle pulse HLA capture](docs/hla_10cycle_sw3.png)
*Hardware logic analyzer (HLA) capture on the FRDM-MCXA156: 1024 samples, 25% pre-trigger, trigger at sample #256. Signals: `sysclk` (`P3_1`), `start` (`D20` / `SW3` `P0_6`), `busy` (`P3_12`), `done` (`P3_13`).*

📖 **Docs:** [Illustrated User Manual](MANUAL.md) · [PDF](MANUAL.pdf). Covers step-by-step workflows, Z7-20 ↔ FRDM-MCXA156 / ESP32 pinout tables, mixed physical + virtual I/O, Force Constant / Clock stimulus, and 1024-sample HLA/VLA debugging.

## Contents

- [Highlights](#highlights)
- [Supported hardware targets](#supported-hardware-targets)
- [Quick start](#quick-start)
- [Key features](#key-features)
- [Architecture](#architecture)
- [Hardware-in-the-loop verification (NXP FRDM-MCXA156)](#hardware-in-the-loop-verification-nxp-frdm-mcxa156)
- [Hardware and GPIO notes](#hardware-and-gpio-notes)
- [Building and installing](#building-and-installing)
- [Testing](#testing)
- [What's new](#whats-new)
- [License and third-party attributions](#license-and-third-party-attributions)
- [Trademark and educational disclaimer](#trademark-and-educational-disclaimer)

## Highlights

- **No FPGA required.** Simulate RTL on a ~$20 Cortex-M33 board with real buttons and LEDs.
- **Mixed physical + virtual I/O**, selected per bit by your `.xdc`: mapped pins use real GPIOs, unmapped pins use the Virtual Z7-20 Board.
- **Zero-pin logic analyzer.** Capture 1024 samples of internal nets and top-level ports in MCU SRAM, with no probe wiring.
- **Offline-first.** Bundled or importable toolchains (Yosys, GHDL, PlatformIO), installed in isolated per-user folders.

## Supported hardware targets

| Target board | MCU | Core / clock | Memory | Transport / flash | Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **NXP FRDM-MCXA156** (`frdm_mcxa156`) | MCXA156VLL | Cortex-M33 @ 96 MHz | 1 MB flash, 120 KB SRAM | MCU-Link LPUART0 VCOM (`VID 0x1FC9`); `arm-none-eabi-g++` + `pyocd` / `LinkServer` / `pio` | ✅ **Verified on hardware** (HIL + 1024-sample HLA) |
| **ESP32-S3 DevKit** (`esp32-s3-devkitc-1`) | ESP32-S3 N16R8 | Dual-core LX7 @ 240 MHz | 16 MB flash, 8 MB PSRAM | USB-CDC / PlatformIO | ⚠️ Not yet tested on hardware (Rust unit tests only) |
| **ESP32-S2 DevKit** (`esp32-s2-devkitm-1`) | ESP32-S2 | Single-core LX7 @ 240 MHz | 4 MB flash | USB-CDC / PlatformIO | ⚠️ Not yet tested on hardware (Rust unit tests only) |
| **Real FPGA (JTAG)** | Zynq-7020, Artix-7, etc. | Native fabric | Vendor bitstream | `openFPGALoader` | Optional external bitstream programming |

## Quick start

1. **Install.** Download the Windows installer from the Releases page, or [build it yourself](#building-and-installing).
2. **Install toolchains.** In the IDE, open the toolchain installer to get OSS CAD Suite (Yosys / Icarus Verilog), optionally GHDL for VHDL, and PlatformIO. An offline archive import is also supported.
3. **Create a project** with your Verilog/SystemVerilog/VHDL sources and an `.xdc` file. Start from the commented FRDM-MCXA156 template and uncomment the pins you want on physical GPIOs.
4. **Simulate** with the built-in virtual board and the waveform viewer (`Run +Duration`, `Restart (t=0)`).
5. **Connect a board.** Plug in the FRDM-MCXA156. The COM port (MCU-Link VCOM) is detected automatically.
6. **Flash Target**, then toggle `SW2` / `SW3` or the Virtual Board, and trigger an HLA capture.

See the [User Manual](MANUAL.md) for the full walkthrough.

## Key features

### IDE
- Tauri v2 + React + TypeScript workspace with drag-resizable panes and **Reset Layout**.
- Flow Navigator, Sources tree, and syntax-highlighted editor (VHDL, Verilog/SV, XDC) with inline error/warning markers and clickable Messages that jump to the line.
- RTL schematic viewer and a detachable Virtual Z7-20 Board window.

### Hardware targets and toolchain
- Automatic Windows PnP/CIM COM port enumeration, MCU model detection and selector.
- Gated **Flash Target** workflow: `arm-none-eabi-g++` + `pyocd` / `LinkServer` (FRDM-MCXA156), or PlatformIO + CXXRTL firmware (ESP32).
- Offline/online OSS CAD Suite, standalone GHDL downloader, and an isolated Python + PlatformIO installer at `%LOCALAPPDATA%\OpenFPGA-ESP\toolchains\platformio`.

### XDC pin mapping (`crates/openfpga-xdc`)
- Single source of truth for the non-multimedia Z7-20 pinout: `sysclk`, `sw[0..1]`, `btn[0..3]`, `ld[0..3]`, `ld4_r/g/b`, `ld5_r/g/b`, Pmod `ja[0..3]`, `jb[0..1]`.
- Commented-by-default `.xdc` templates for FRDM-MCXA156, ESP32-S3 and ESP32-S2, plus DRC validation.
- Per-bit input muxing: uncommented pins read physical GPIOs (`HW_INPUT_MASK`); commented, unmapped or unlocked inputs read the Virtual Board (`virtual_override_mask`, `VIRT_REL` / `VIRT_REL_ALL`).
- Outputs mirror simultaneously to physical GPIOs (`HW_OUTPUT_MASK`), Virtual Board LEDs and the HLA ring buffer. Virtual LEDs reflect only their active `.xdc` port; there are no hardcoded switch-to-LED mappings.
- Input modes: **Virtual Board Only**, locked hardware-only inputs, and per-button **Unlock / Lock HW** overrides in mixed mode.

### HLA / VLA waveform and stimulus engine (`crates/openfpga-wave`)
- Strict 1024-sample ceiling (`MAX_ILA_SAMPLES = 1024`), with source badges: `PIN Px_y`, `PIN GPIOx`, `VIRTUAL / FORCED`, `INTERNAL NET`.
- Continuous **append mode** across triggers, with **Stop** and **Clear**.
- **Export PNG** (2× scale) and **Export VCD** (IEEE-1364, `openfpga_hla_capture.vcd`).
- Fill Screen (`Esc` to exit), classic black-and-green rendering, and a dedicated waveform right-click menu.
- Auto-populated HDL probes, inline Force Constant dropdowns (`0`/`1`, `0`–`F`), HDL output evaluation for forced inputs, and incremental **Run +Duration** / **Restart (t=0)**.

## Architecture

```text
ui/                   Tauri v2 desktop shell (Rust backend + React / TypeScript / Tailwind)
crates/               Rust Cargo workspace
├─ openfpga-xdc       XDC parser, Virtual Z7-20 ↔ target pin map, DRC, physical/virtual arbitration
├─ openfpga-sta       Yosys elaboration, RTL graph extraction, CXXRTL name-mangling & verifier, STA
├─ openfpga-hw        Toolchain resolution/flashing, COM + JTAG detection, serial transport (`LOADB`/`REG` + COBS)
├─ openfpga-wave      VCD parser, ILA trigger ring buffer, forced-stimulus waveform generator
├─ openfpga-asm       RV32I / RV16I-Lite assembler and golden RV32I differential lockstep fuzzer
└─ openfpga-toolchain Offline toolchain archive importer and verification
firmware/             C++20 `DelayedWire`, bare-metal Cortex-M33 (`frdm_mcxa156`), and ESP32 CXXRTL harnesses
examples/             Ready-to-open example projects (`rv32i_frdm_mcxa156`)
docs/                 Images and supporting documentation
```

## Hardware-in-the-loop verification (NXP FRDM-MCXA156)

```mermaid
flowchart LR
    UI["Virtual Z7-20 Board (Lock/Unlock Override)"] -->|"IN:hex_mask / IN:0000"| SERIAL["Tauri Rust Serial Transport (115,200 baud)"]
    SERIAL -->|"LPUART0 (P0_2/P0_3)"| MCU["NXP FRDM-MCXA156 (Cortex-M33 @ 96 MHz)"]
    PHYS["Physical GPIO (SW2 P1_7, SW3 P0_6/P3_29)"] -->|"Active-Low + MRCC0 Clocks"| MCU
    MCU -->|"Half-Cycle CXXRTL Eval + D12 RGB (P3_12/P3_13)"| RING["1024-Sample SRAM HLA Ring Buffer"]
    RING -->|"ILA_SAMPLE / ILA_DONE / OUT"| SERIAL
    SERIAL --> WAVE["HLA Waveform Viewer (Append Timeline, Export PNG/VCD)"]
```

The bare-metal firmware handles `Reset_Handler` with FPU enable (`CPACR`), VTOR setup, 120 KB SRAM ECC initialization (`0x20000000`–`0x2001E000`), `MRCC0` clock/reset release for `PORT0..PORT4`, `GPIO0..GPIO4` and `LPUART0`, half-cycle `sysclk` CXXRTL stepping, and active-low sensing of `SW2` (`P1_7`) and `SW3` (`P0_6` / `P3_29`).

### Toolchain, footprint and tests

| Item | Result |
| :--- | :--- |
| Silicon and memory | NXP `MCXA156VLL`, Cortex-M33, 1 MB flash, 120 KB ECC SRAM |
| Compiler / flasher | `arm-none-eabi-g++` (Arm GNU Toolchain 13.3.Rel1, `-O2`, hard-float) + `pyocd` (`mcxa156`) |
| Serial link | MCU-Link `LPUART0` VCOM (`P0_2` RX / `P0_3` TX), 115,200 baud 8N1 (86.8 µs/byte) |
| Firmware (`frdm_mcxa156_hil.elf`, `rv32_top`) | 32,248 B `.text`, 120 B `.data`, 12,744 B `.bss` (45,112 B dec; **SRAM ≈ 12.6 KB << 120 KB**) |
| HLA ring buffer | 1024 × 32-bit (4,096 B in `.bss`); 25% pre-trigger (256) / 75% post-trigger (768) |
| Rust tests (`cargo test --workspace --offline`) | 52 passed, 0 failed, 2 ignored (need `OSS_CAD_SUITE_PATH`) |
| Host C++20 `DelayedWire` test (`g++ -std=c++20`) | 0 warnings/errors (`DelayedWire glitch & setup-violation test PASSED`) |
| Frontend (`tsc -b && vite build`) | 0 TypeScript/Vite errors (1959 modules) |

<details>
<summary><strong>Cycle-accurate timing and latency measurements (10-cycle pulse FSM)</strong></summary>

Measured on the virtual RTL timescale (100 MHz nominal `sysclk`, T<sub>clk</sub> = 10.0 ns, half-cycle step Δt = 5.0 ns) and over the physical `COM12` UART link (115,200 baud, 8N1 = 86.8 µs/byte).

| Metric | Measured value | Observation |
| :--- | :--- | :--- |
| HLA sampling resolution | 0.5 `sysclk` cycle (5.0 ns virtual RTL) | Two samples per clock period (`sysclk = 0` phase, then `sysclk = 1` posedge phase) |
| Pre-trigger history window | 256 samples (128.0 cycles / 1,280 ns) | Samples `0–255` idle (`start = 0`, `busy = 0`, `done = 1`, `OUT:0002`, `D12` green) |
| Trigger detection latency | 0 cycles (0.0 ns, exact sample) | `start` rising edge (`0 → 1`) captured at sample `#256` (`ILA_DONE:256`) |
| FSM entry latency (`start` → `busy`) | 0.5–1.0 `sysclk` cycle (1 posedge / 5.0–10.0 ns) | Sample `#256 → #257`: `busy` (`P3_12`) asserts `1` and `done` (`P3_13`) drops `0` on the next posedge |
| Active pulse duration (`busy == 1`) | 10.0 `sysclk` cycles (20 samples / 100.0 ns) | Samples `#257–#276`, `cycle_cnt` counts `1 → 10` with zero cycle slip |
| FSM exit / recovery latency | 0 extra cycles (Sample `#277` / 1,385 ns) | At posedge 10 (`#277`), `busy` clears `1 → 0` and `done` returns `0 → 1` simultaneously |
| Post-trigger idle window | 747 samples (373.5 cycles / 3,735 ns) | Samples `#277–#1023` remain idle (`767` total post-trigger samples minus `20` active samples) |
| Host → MCU input latency (`IN:0002\n`) | ~0.78 ms wire time (9 bytes @ 115,200 baud) | Virtual Board unlock or physical `SW3` (`P0_6`) updates `IN` telemetry in `< 1 ms` |
| Full 1024-sample dump (`ILA_SAMPLE`) | ~0.89 s burst (1,024 × 10 bytes @ 115,200 baud) | Streams all 1,024 32-bit hex words over the `LPUART0` hardware FIFO with zero overrun |

</details>

## Hardware and GPIO notes

- **FRDM-MCXA156 buttons (verified).** Per NXP UM12121, `SW2` is on `P1_7` (active-low, external pull-up). `SW3` (`ISPMODE_N`) is on `P0_6` (active-low, external pull-up); `P3_29` is also sampled for MCXA153 compatibility. Keep the Virtual Board **Locked** (or closed) when testing physical buttons. **Lock / Unlock Override** releases virtual control with `IN:0000` on close or lock.
- **ESP32-S3 / ESP32-S2 status.** Firmware scaffolds, XDC mappings and COBS + CRC16 host transport pass the Rust unit tests but have **not been validated on physical boards**. On ESP32-S3 DevKits, `GPIO39–GPIO42` (`ja[2..3]`, `jb[0..1]`) default to JTAG (`MTCK`, `MTDO`, `MTDI`, `MTMS`) and are released with `gpio_reset_pin()` in firmware. Do not attach an external JTAG debugger to them at the same time.
- **`sysclk`.** CXXRTL steps the design clock in software (`Design::step()`), so the mapped `sysclk` GPIO is an optional tick indicator, not an external MHz clock input.

## Building and installing

**Prerequisites**
- Rust toolchain (`cargo`)
- Node.js and `npm`
- Optional, for bare-metal MCXA156 firmware builds: `arm-none-eabi-g++` and `pyocd`

**Build the Windows NSIS installer**

```powershell
npm --prefix ui run build
npm --prefix ui run tauri build -- --bundles nsis
```

The installer is configured in `ui/src-tauri/tauri.conf.json` (`"installMode": "both"`, `"allowDowngrades": true`), so it supports a custom install path and per-user or per-machine installs. The uninstaller (`nsis/hooks.nsh`) has an unchecked-by-default option to also delete downloaded Yosys, GHDL and PlatformIO toolchains.

## Testing

```powershell
cargo test --workspace --offline      # Rust workspace (2 tests need OSS_CAD_SUITE_PATH)
npm --prefix ui install
npm --prefix ui run build             # tsc -b && vite build
```

## What's new

### v1.3.0
- **RV32I soft-core flow, `openfpga-asm` and Assembly Terminal:** native Rust RV32I / RV16I-Lite assembler (`crates/openfpga-asm`), `rv32_top.v` example project (`examples/rv32i_frdm_mcxa156/`), Assembly Terminal tab, and UART `LOADB:<addr>:<hex>` / `REG:<idx>` firmware streaming & register peek.
- **Differential lockstep fuzzer (`crates/openfpga-asm/src/rv32_ref.rs`):** golden RV32I reference stepper with one-click **Run Lockstep Fuzz** + **Inject Bug** verification reporting exact mismatch cycle, PC, instruction, and expected vs. actual state.
- **Turbo Host Mode, Split-Brain Co-Sim, Time-Travel and Chaos / Fault Sweep (`host_accel.rs`):** multi-core host batch evaluation, Split-Brain UART I/O mirroring, periodic **Time-Travel Snapshots** (`Step Back -1000` + scrubber), and parallel fault injection (`Stuck-At-0`, `Stuck-At-1`, `SEU Bit-Flip`).
- **Dynamic toggle / power activity heatmap and Ghost LED preview:** per-net switching activity (`alpha`, `COOL`/`WARM`/`HOT`) across `WaveformIlaView` and `RtlSchematicView`, plus non-mutating hover preview (`preview_virtual_inputs`) on Virtual Z7-20 switches/buttons.
- **Upgraded RTL Schematic viewer:** orthogonal Manhattan wire routing, `IN`/`OUT`/`IO` direction badges, pan/zoom/minimap, hover/click net tracing, cell-type color coding, toggleable net labels & heatmap tint, and scrollable editor tab bar.
- **Dark / Light / System theme and Virtual Board fixes:** persisted `openfpga_theme` toggle in Settings popover, CSS variable design tokens across IDE panels, responsive non-clipping Virtual Board layout, and dynamic board-aware pin labels (`FRDM-MCXA156` vs. `ESP32`).
- **CXXRTL name-mangling and sub-cycle `DelayedWire`:** `mangle_cxxrtl_ident` / `verify_cxxrtl_pin_map_match` (`OPENFPGA_CXXRTL_CLASS p_rv32__top`) and C++20 `DelayedWire` (`firmware/common/delayed_wire.hpp`) for sub-cycle gate-delay & glitch timing mode.

### v1.2.0
- **End-to-end FRDM-MCXA156 bare-metal HIL and half-cycle HLA (hardware verified):** FPU enable, VTOR setup, SRAM ECC init, MRCC0 clock/reset release, half-cycle `sysclk` stepping, and active-low `SW2` / `SW3` sensing.
- **Continuous append-mode HLA and waveform exports:** persistent timeline across triggers with Stop/Clear, isolated waveform context menu, PNG (2×) and VCD export.
- **Virtual Z7-20 Lock / Unlock Override and strictly XDC-driven LEDs:** `IN:0000` auto-release on close/lock; every virtual LED reflects only its `.xdc` port.

### v1.1.0
- **FRDM-MCXA156 (`MCXA156VLL`) target support:** MCU-Link VCOM auto-detection, `.xdc` template (`XdcTemplateKind::FrdmMcxa156`), and a CMSIS-DAP / `pyocd` / `LinkServer` / PlatformIO Zephyr flash pipeline.
- **Per-bit mixed physical + virtual input muxing** with mirrored outputs.
- **Virtual Board Only mode** and 3-mode input locking.
- **Zero-pin 1024-sample in-processor HLA/VLA** with resizable panes and waveform context menus.

## License and third-party attributions

OpenFPGA-ESP is released under the [Apache License 2.0](LICENSE).

| Component | License | Role |
| :--- | :--- | :--- |
| Yosys & CXXRTL | ISC / BSD-2-Clause | RTL synthesis, netlist extraction, cycle-accurate C++ simulation |
| GHDL | GPL-2.0-or-later | Optional VHDL elaboration, synthesis and VCD simulation (downloaded separately, not bundled) |
| Tauri v2 | Apache-2.0 / MIT | Desktop runtime and native IPC |
| React, Vite, Tailwind CSS | MIT | IDE frontend, Virtual Z7-20 Board, canvas waveform renderer |
| CMSIS device headers (MCXA156) | Apache-2.0 | Cortex-M33 / MCXA156 register definitions |
| pyOCD & openFPGALoader | Apache-2.0 | CMSIS-DAP flashing and JTAG bitstream programming |

## Trademark and educational disclaimer

OpenFPGA-ESP is an independent, open-source educational project. It is **not** affiliated with, endorsed by, or sponsored by Digilent Inc., Advanced Micro Devices, Inc. (AMD), Xilinx, Inc., NXP Semiconductors, or Espressif Systems. All product names, board designations (such as PYNQ-Z1, XC7Z020 and FRDM-MCXA156) and trademarks mentioned for pin-compatibility reference belong to their respective owners. No proprietary vendor logos, bitstreams or IP files are included in this repository.
