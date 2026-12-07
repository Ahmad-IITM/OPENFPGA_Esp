# OpenFPGA-ESP

[![License: Apache-2.0](https://img.shields.io/badge/License-Apache--2.0-blue.svg)](LICENSE)
[![Target: NXP FRDM-MCXA156](https://img.shields.io/badge/HIL_Target-NXP_FRDM--MCXA156-green.svg)](#hardware-in-the-loop-hil-verification--benchmarks--nxp-frdm-mcxa156)
[![Target: ESP32-S3 / S2](https://img.shields.io/badge/HIL_Target-ESP32--S3_%7C_S2-orange.svg)](#supported-hardware-targets)

An open-source, offline-first Windows desktop EDA and hardware-in-the-loop (HIL) platform **bridging the gap between microcontrollers and FPGAs**. OpenFPGA-ESP pairs a Vivado-style IDE and **Virtual Z7-20** target board with **ESP32-S3**, **ESP32-S2**, and **NXP FRDM-MCXA156** microcontrollers running cycle-accurate **CXXRTL** RTL models—plus optional JTAG programming for real FPGAs.

> **[Read the Illustrated User Manual (MANUAL.md)](MANUAL.md)** · **[Download PDF (MANUAL.pdf)](MANUAL.pdf)** for step-by-step workflows, Z7-20 ↔ ESP32 / FRDM-MCXA156 pinout tables, mixed physical + virtual I/O, Force Constant/Clock stimulus, and 1024-sample HLA/VLA debugging guides.

## What's New in v1.2.0

- **End-to-End NXP FRDM-MCXA156 Bare-Metal HIL & Half-Cycle HLA**: Bare-metal `Reset_Handler` with FPU enable (`CPACR`), VTOR setup, `120 KB` SRAM ECC initialization (`0x20000000`–`0x2001E000`), `MRCC0` clock/reset release for `PORT0..PORT4`, `GPIO0..GPIO4`, and `LPUART0`, half-cycle `sysclk` CXXRTL stepping, and active-low external pull-up sensing on `SW2` (`P1_7`) and `SW3` (`P0_6` / `P3_29`).
- **Continuous Append-Mode HLA & Waveform Exports (`WaveformIlaView`)**: Persistent timeline append mode across consecutive triggers with **Stop** and **Clear** controls, isolated waveform right-click context menu, high-resolution **Export PNG** (2× scale), and IEEE-1364 **Export VCD** (`openfpga_hla_capture.vcd`).
- **Virtual Z7-20 Lock / Unlock Override & Strictly XDC-Driven LEDs**: Explicit **Lock / Unlock Override** toggle (`IN:0000` auto-release on close/lock) with all hardcoded switch-to-LED mappings removed so every Virtual Board LED reflects only its active `.xdc` RTL port.

## What's New in v1.1.0

- **NXP FRDM-MCXA156 (`MCXA156VLL`) Target Support**: ARM Cortex-M33 @ 96 MHz, 1 MB Flash, 120 KB SRAM, automatic **MCU-Link VCOM** detection (`VID 0x1FC9`), commented Z7-20 ↔ FRDM-MCXA156 `.xdc` template (`XdcTemplateKind::FrdmMcxa156`), and CMSIS-DAP / `pyocd` / `LinkServer` / PlatformIO Zephyr flash pipeline.
- **Per-Bit Mixed Physical + Virtual Input Muxing & Mirrored Outputs**: Uncommented `.xdc` pins read physical GPIOs (`HW_INPUT_MASK`), while commented/unmapped or unlocked inputs read from the Virtual Z7-20 Board (`virtual_override_mask` + `VIRT_REL` / `VIRT_REL_ALL`). Outputs mirror simultaneously across physical GPIOs (`HW_OUTPUT_MASK`), Virtual Board LEDs, and the 1024-sample HLA ring buffer.
- **Virtual Board Only & 3-Mode Input Locking**: Dedicated **Virtual Board Only** target mode, locked ESP32-only inputs, and per-button **Unlock / Lock HW** overrides in **ESP32 + Mock HIL** mixed mode.
- **Zero-Pin 1024-Sample In-Processor HLA/VLA**: Probe internal CXXRTL nets and top ports in SRAM (`MAX_ILA_SAMPLES = 1024`) with zero external probe wiring, plus resizable panes and waveform trace context menus.

## Supported Hardware Targets

| Target Board | MCU / Device | Core / Clock | Memory | Transport / Flash |
| :--- | :--- | :--- | :--- | :--- |
| **ESP32-S3 DevKit** (`esp32-s3-devkitc-1`) | ESP32-S3 N16R8 | Dual-core LX7 @ 240 MHz | 16 MB Flash, 8 MB PSRAM | USB-CDC / PlatformIO (`pio`) |
| **ESP32-S2 DevKit** (`esp32-s2-devkitm-1`) | ESP32-S2 | Single-core LX7 @ 240 MHz | 4 MB Flash | USB-CDC / PlatformIO (`pio`) |
| **NXP FRDM-MCXA156** (`frdm_mcxa156`) | MCXA156VLL | ARM Cortex-M33 @ 96 MHz | 1 MB Flash, 120 KB SRAM | MCU-Link LPUART0 VCOM (`VID 0x1FC9`) / `arm-none-eabi-g++` + `pyocd` / `LinkServer` / `pio` |
| **Real FPGA (JTAG)** | Zynq-7020 / Artix-7 / etc. | Native FPGA Fabric | Vendor Bitstream | `openFPGALoader` JTAG |

## Hardware-in-the-Loop (HIL) Verification & Benchmarks — NXP FRDM-MCXA156

```mermaid
flowchart LR
    UI["Virtual Z7-20 Board (Lock/Unlock Override)"] -->|"IN:hex_mask / IN:0000"| SERIAL["Tauri Rust Serial Transport (115,200 baud)"]
    SERIAL -->|"LPUART0 (P0_2/P0_3)"| MCU["NXP FRDM-MCXA156 (Cortex-M33 @ 96 MHz)"]
    PHYS["Physical GPIO (SW2 P1_7, SW3 P0_6/P3_29)"] -->|"Active-Low + MRCC0 Clocks"| MCU
    MCU -->|"Half-Cycle CXXRTL Eval + D12 RGB (P3_12/P3_13)"| RING["1024-Sample SRAM HLA Ring Buffer"]
    RING -->|"ILA_SAMPLE / ILA_DONE / OUT"| SERIAL
    SERIAL --> WAVE["HLA Waveform Viewer (Append Timeline, Export PNG/VCD)"]
```

### Toolchain, Footprint & Test Suite

| Verification Item | Measured Result |
| :--- | :--- |
| **Target Silicon & Memory** | NXP `MCXA156VLL` (`Cortex-M33`, `1 MB` Flash, `120 KB` ECC SRAM @ `0x20000000`–`0x2001E000`) |
| **Compiler & Flasher** | `arm-none-eabi-g++` (`Arm GNU Toolchain 13.3.Rel1`, `-O2`, hard-float) + `pyocd` (`mcxa156`) |
| **Serial Link** | MCU-Link `LPUART0` VCOM (`P0_2` RX / `P0_3` TX) @ `115,200` baud (`8N1`, `86.8 µs/byte`) |
| **Firmware Footprint (`frdm_mcxa156_hil`)** | `39,860 bytes` raw `.bin` (`38,780 B` `.text`, `120 B` `.data`, `12,728 B` `.bss`, `dec = 51,628 B`) |
| **HLA Ring Buffer Capacity** | `1024 × 32-bit` (`4,096 bytes` in `.bss` SRAM; `25%` pre-trigger `256` / `75%` post-trigger `768`) |
| **Rust Workspace Tests (`cargo test --workspace --offline`)** | `41 passed, 0 failed, 2 ignored` (optional `OSS_CAD_SUITE_PATH` integration tests) |
| **Frontend Bundle (`tsc -b && vite build`)** | `0` TypeScript/Vite errors (`1957` modules transformed) |

### Cycle-Accurate Timing, Delay & Latency Measurements (`10-Cycle Pulse FSM`)

Measured across both **virtual RTL timescale** (`100 MHz` `sysclk`, `T_clk = 10.0 ns`, half-cycle sample step `Δt = 5.0 ns`) and **physical `COM12` UART transport** (`115,200` baud):

| Timing / Delay Metric | Measured Exact Value | Sample / Cycle Coordinates & Hardware Observation |
| :--- | :--- | :--- |
| **HLA Sampling Resolution** | **`0.5` `sysclk` cycles (`5.0 ns` RTL)** | Two samples per clock period (`sysclk = 0` phase, then `sysclk = 1` posedge phase) |
| **Pre-Trigger History Window** | **`256` samples (`128.0` `sysclk` cycles / `1,280 ns`)** | Samples `0–255`: idle steady state (`start = 0`, `busy = 0`, `done = 1`, `OUT:0002`, `D12` Green) |
| **Trigger Detection Latency (`start` → Marker `T`)** | **`0` cycles (`0.0 ns` RTL, exact sample)** | Sample `#256`: `start` rising edge (`0 → 1`) captured at exact trigger index `256` (`ILA_DONE:256`) |
| **FSM Entry Latency (`start` Rise → `busy` Assert)** | **`1` posedge (`0.5`–`1.0` `sysclk` cycle / `5.0`–`10.0 ns`)** | Sample `#256 → #257`: `busy` (`P3_12`) asserts `1` and `done` (`P3_13`) drops `0` on next `sysclk` posedge |
| **Active Pulse Duration (`busy == 1`)** | **`10.0` exact `sysclk` cycles (`20` samples / `100.0 ns`)** | Samples `#257–#276` (`cycle_cnt` counts `1` through `10` with zero cycle slip) |
| **FSM Exit / Recovery Latency (`cycle 10` → `done == 1`)** | **`0` extra cycles (`Sample #277` / `1,385 ns`)** | Sample `#277` (10th posedge after entry): `busy` clears `1 → 0` and `done` returns `0 → 1` simultaneously |
| **Post-Trigger Observation Window** | **`747` samples (`373.5` `sysclk` cycles / `3,735 ns`)** | Samples `#277–#1023` remain idle (`busy = 0`, `done = 1`, `D12` returns solid Green) |
| **Host → MCU Input Injection Latency (`IN:0002\n`)** | **`~0.78 ms` wire time (`9 bytes` @ `115,200` baud)** | Virtual Board unlock or physical `SW3` (`P0_6`) reflects in `IN` telemetry within `< 1 ms` |
| **Full `1024`-Sample HLA Dump Latency (`ILA_SAMPLE`)** | **`~89 ms` burst (`1024 × 10 B` @ `115,200` baud)** | Streams all `1024` 32-bit hex words over `LPUART0` FIFO without overrun |

### Captured Hardware Logic Analyzer (HLA) Waveform

![NXP FRDM-MCXA156 10-Cycle Pulse HLA Capture](docs/hla_10cycle_sw3.png)
*Cycle-accurate HLA capture (`1024` samples, `25%` pre-trigger at `Sample #256`) on the NXP FRDM-MCXA156 showing `sysclk` (`P3_1`), `start` (`D20` / `SW3` `P0_6`), `busy` (`P3_12`), and `done` (`P3_13`).*

## Key Features

- **Vivado-Style IDE & Resizable Panes (`ui/`)**: Tauri v2 + React + TypeScript workspace with drag-resizable splitters, **Reset Layout**, Flow Navigator, Sources tree, Vivado-style syntax-highlighted code editor (VHDL, Verilog/SV, XDC) with inline error/warning highlights and clickable `Messages` jump-to-line, RTL Schematic viewer, and detachable Virtual Z7-20 Board window.
- **Multi-Target ESP32 & MCXA156 HIL Serial Detection**: Automatic Windows PnP/CIM COM port enumeration, MCU model detection & selector, and gated **Flash Target** workflow using `arm-none-eabi-g++` + `pyocd` / `LinkServer` or PlatformIO (`pio`) + CXXRTL simulation firmware.
- **Built-In Toolchain, GHDL & Isolated Python/PlatformIO Installer**: Offline/online OSS CAD Suite (Yosys / Icarus Verilog), standalone **GHDL** downloader for VHDL elaboration/synthesis/simulation, and an isolated Python + PlatformIO installer (`%LOCALAPPDATA%\OpenFPGA-ESP\toolchains\platformio`).
- **Z7-20 ↔ Hardware GPIO XDC Mapping (`crates/openfpga-xdc`)**: Single-source-of-truth non-multimedia pinout mapping (`sysclk`, `sw[0..1]`, `btn[0..3]`, `ld[0..3]`, `ld4_r/g/b`, `ld5_r/g/b`, Pmod `ja[0..3]`, `jb[0..1]`) with commented-by-default `.xdc` templates for FRDM-MCXA156, ESP32-S3, and ESP32-S2 plus DRC validation.
- **Unified HLA / VLA 4-Pane Waveform & Stimulus Engine (`crates/openfpga-wave`)**:
  - Strict **1024-sample ceiling (`MAX_ILA_SAMPLES = 1024`)**, optional pinless or physical GPIO input resolution, and signal source badges (`PIN Px_y`, `PIN GPIOx`, `VIRTUAL / FORCED`, `INTERNAL NET`).
  - **Fill Screen** toggle (`Esc` to exit), classic black-and-green waveform rendering, isolated waveform right-click context menu, **Export PNG** (2× scale) & **Export VCD**, auto-populated HDL code probes, inline `0`/`1` & `0`–`F` Force Constant dropdowns, HDL output evaluation for forced inputs, and incremental **`Run +Duration`** / **`Restart (t=0)`** simulation.

## Architecture

- **Desktop Shell (`ui/`)**: Tauri v2 (Rust backend + React, TypeScript, Tailwind CSS).
- **Core Engine (`crates/`)**: Rust Cargo workspace:
  - `openfpga-xdc`: XDC constraint parser, Virtual Z7-20 ↔ target pin map, DRC validator, and physical/virtual arbitration.
  - `openfpga-sta`: Yosys elaboration, RTL graph extraction, CXXRTL generation, and Static Timing Analysis.
  - `openfpga-hw`: Toolchain resolution/flashing, COM port & JTAG detection, serial transport, and HIL telemetry.
  - `openfpga-wave`: VCD parser, ILA trigger capture ring buffer, and forced stimulus waveform generator.
  - `openfpga-toolchain`: Offline toolchain archive importer and verification.
- **Firmware (`firmware/`)**: Bare-metal Cortex-M33 (`frdm_mcxa156`) and PlatformIO / Arduino (`esp32s3`, `esp32s2`) CXXRTL HIL harnesses.

## Building & Installing

### Prerequisites (Development)
- Rust toolchain (`cargo`)
- Node.js & `npm`
- Optional for bare-metal MCXA156 firmware builds: `arm-none-eabi-g++` + `pyocd`

### Build NSIS Installer (Windows)
The Windows NSIS installer is configured in `ui/src-tauri/tauri.conf.json` with `"installMode": "both"`, `"allowDowngrades": true` (custom install path + per-user/per-machine), and `nsis/hooks.nsh` (uninstaller checkbox, unchecked by default, to optionally delete downloaded Yosys, GHDL, and PlatformIO toolchains):

```powershell
npm --prefix ui run build
npm --prefix ui run tauri build -- --bundles nsis
```

## Hardware & GPIO Notes

- **NXP FRDM-MCXA156 User Buttons (`SW2` vs. `SW3`):** Per NXP UM12121, `SW2` is wired to `P1_7` (active-low with external pull-up) and `SW3` (`ISPMODE_N`) is wired to `P0_6` (active-low with external pull-up; `P3_29` is also sampled for MCXA153 compatibility). Keep the Virtual Board **Locked** (or closed) when testing physical buttons.
- **ESP32-S3 JTAG Pins (`GPIO39–GPIO42` / `ja[2..3]`, `jb[0..1]`):** On ESP32-S3 DevKits, `GPIO39–GPIO42` default to JTAG (`MTCK`, `MTDO`, `MTDI`, `MTMS`). The firmware explicitly calls `gpio_reset_pin()` before `pinMode(..., OUTPUT)` to release them as normal digital outputs—do **not** use external JTAG debugging on `GPIO39–GPIO42` simultaneously.
- **System Clock (`sysclk`):** Since CXXRTL steps the design clock in software (`Design::step()`), the mapped `sysclk` GPIO acts as an optional software clock/tick output indicator rather than an external MHz crystal clock input.

## License & Third-Party Attributions

OpenFPGA-ESP is released under the **[Apache License 2.0](LICENSE)** (or dual-licensed under **MIT / Apache-2.0**—add a `LICENSE` file in the repository root matching your preferred badge).

### Third-Party Open-Source Components & Toolchains
| Component | License | Role in OpenFPGA-ESP |
| :--- | :--- | :--- |
| **Yosys & CXXRTL** | ISC / BSD-2-Clause | RTL synthesis, netlist extraction, and cycle-accurate C++ simulation backend |
| **GHDL** | GPL-2.0-or-later | Optional VHDL elaboration, synthesis, and VCD simulation |
| **Tauri v2** | Apache-2.0 / MIT | Cross-platform Rust desktop application runtime and native IPC |
| **React, Vite & Tailwind CSS** | MIT | Frontend IDE, Virtual Z7-20 Board, and HTML5 Canvas waveform renderer |
| **CMSIS Device Headers (`MCXA156`)** | Apache-2.0 | Arm Cortex-M33 & NXP MCXA156 peripheral register definitions |
| **pyOCD & openFPGALoader** | Apache-2.0 | CMSIS-DAP MCU flashing and JTAG FPGA bitstream programming |

## Trademark & Educational Disclaimer

OpenFPGA-ESP is an independent, open-source educational project. It is **not** affiliated with, endorsed by, or sponsored by Digilent Inc., Advanced Micro Devices, Inc. (AMD), Xilinx, Inc., NXP Semiconductors, or Espressif Systems. All product names, board designations (such as PYNQ-Z1, XC7Z020, and FRDM-MCXA156), and trademarks mentioned for pin-compatibility reference belong to their respective owners. No proprietary vendor logos, bitstreams, or IP files are included in this repository.
