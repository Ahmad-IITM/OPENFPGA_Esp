# OpenFPGA-ESP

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
| **Serial Link** | MCU-Link `LPUART0` VCOM (`P0_2` RX / `P0_3` TX) @ `115,200` baud |
| **Firmware Footprint (`frdm_mcxa156_hil`)** | `39,860 bytes` raw `.bin` (`38,780 B` `.text`, `120 B` `.data`, `12,728 B` `.bss`, `dec = 51,628 B`) |
| **HLA Ring Buffer Capacity** | `1024` samples (`MAX_ILA_SAMPLES = 1024` in on-chip `.bss` SRAM) |
| **Rust Workspace Tests (`cargo test --workspace --offline`)** | `41 passed, 0 failed, 2 ignored` (optional `OSS_CAD_SUITE_PATH` integration tests) |
| **Frontend Bundle (`tsc -b && vite build`)** | `0` TypeScript/Vite errors (`1957` modules transformed) |

### Cycle-Accurate HLA Timing Benchmark (`10-Cycle Pulse FSM`)

| Capture Window (Half-Cycle Samples) | Observed Signal Behavior |
| :--- | :--- |
| **Samples `0–255` (Pre-Trigger History)** | Idle steady state (`start = 0`, `busy = 0`, `done = 1`) |
| **Sample `#256` (`T` Trigger Marker)** | Rising edge on `start` (`D20` / `SW3` `P0_6` or Virtual Override) |
| **Samples `257–276` (`20` Half-Cycle Samples = `10.0` `sysclk` Cycles)** | Active pulse window (`busy = 1`, `done = 0`) |
| **Samples `277–1023` (Post-Trigger Completion)** | Return to idle (`busy = 0`, `done = 1`) |

![FRDM-MCXA156 HLA 10-Cycle SW3 Continuous Append Capture](docs/hla_10cycle_sw3.png)

## Key Features

- **Vivado-Style IDE & Resizable Panes (`ui/`)**: Tauri v2 + React + TypeScript workspace with drag-resizable splitters, **Reset Layout**, Flow Navigator, Sources tree, Vivado-style syntax-highlighted code editor (VHDL, Verilog/SV, XDC) with inline error/warning highlights and clickable `Messages` jump-to-line, RTL Schematic viewer, and detachable Virtual Z7-20 Board window.
- **Multi-Target ESP32 HIL & Serial COM Detection**: Automatic Windows PnP/CIM COM port enumeration, ESP32-S3 / ESP32-S2 model detection & selector, and gated **Flash ESP32** workflow using PlatformIO (`pio`) + CXXRTL simulation firmware.
- **Built-In Toolchain, GHDL & Isolated Python/PlatformIO Installer**: Offline/online OSS CAD Suite (Yosys / Icarus Verilog), standalone **GHDL** downloader for VHDL elaboration/synthesis/simulation, and an isolated Python + PlatformIO installer (`%LOCALAPPDATA%\OpenFPGA-ESP\toolchains\platformio`).
- **Z7-20 ↔ ESP32 GPIO XDC Mapping (`crates/openfpga-xdc`)**: Single-source-of-truth non-multimedia pinout mapping (`sysclk`, `sw[0..1]`, `btn[0..3]`, `ld[0..3]`, `ld4_r/g/b`, `ld5_r/g/b`, Pmod `ja[0..3]`, `jb[0..1]`) with commented-by-default `.xdc` templates for ESP32-S3 and ESP32-S2 and DRC validation.
- **Unified HLA / VLA 4-Pane Waveform & Stimulus Engine (`crates/openfpga-wave`)**:
  - Strict **1024-sample ceiling (`MAX_ILA_SAMPLES = 1024`)**, optional pinless or physical GPIO input resolution, and signal source badges (`PIN GPIOx`, `VIRTUAL / FORCED`, `INTERNAL NET`).
  - **Fill Screen** toggle (`Esc` to exit), classic black-and-green waveform rendering, analog step/linear & trace color context menus, auto-populated HDL code probes, inline `0`/`1` & `0`–`F` Force Constant dropdowns, HDL output evaluation for forced inputs, and incremental **`Run +Duration`** / **`Restart (t=0)`** simulation.

## Architecture

- **Desktop Shell (`ui/`)**: Tauri v2 (Rust backend + React, TypeScript, Tailwind CSS).
- **Core Engine (`crates/`)**: Rust Cargo workspace:
  - `openfpga-xdc`: XDC constraint parser, Virtual Z7-20 ↔ ESP32 pin map, DRC validator, and physical/virtual arbitration.
  - `openfpga-sta`: Yosys elaboration, RTL graph extraction, CXXRTL generation, and Static Timing Analysis.
  - `openfpga-hw`: PlatformIO resolution/flashing, COM port & JTAG detection, USB-CDC COBS+CRC16 transport, and HIL telemetry.
  - `openfpga-wave`: VCD parser, ILA trigger capture ring buffer, and forced stimulus waveform generator.
  - `openfpga-toolchain`: Offline toolchain archive importer and verification.
- **Firmware (`firmware/`)**: PlatformIO / Arduino HIL harness for ESP32-S3 and ESP32-S2.

## Building & Installing

### Prerequisites (Development)
- Rust toolchain (`cargo`)
- Node.js & `npm`

### Build NSIS Installer (Windows)
The Windows NSIS installer is configured in `ui/src-tauri/tauri.conf.json` with `"installMode": "both"`, `"allowDowngrades": true` (custom install path + per-user/per-machine), and `nsis/hooks.nsh` (uninstaller checkbox, unchecked by default, to optionally delete downloaded Yosys, GHDL, and PlatformIO toolchains):

```powershell
npm --prefix ui run build
npm --prefix ui run tauri build -- --bundles nsis
```

## Hardware & GPIO Notes (ESP32-S3)

- **JTAG Pins (`GPIO39–GPIO42` / `ja[2..3]`, `jb[0..1]`):** On ESP32-S3 DevKits, `GPIO39–GPIO42` default to JTAG (`MTCK`, `MTDO`, `MTDI`, `MTMS`). The firmware explicitly calls `gpio_reset_pin()` before `pinMode(..., OUTPUT)` to release them as normal digital outputs—do **not** use external JTAG debugging on `GPIO39–GPIO42` simultaneously.
- **System Clock (`GPIO18` / `sysclk`):** Since CXXRTL/HIL steps the design clock in software (`Design::step()`), `GPIO18` acts as an optional software clock/tick output indicator rather than a 125 MHz hardware clock input.
- **Pmod Direction (`ja[0..3]`, `jb[0..1]`):** Currently mapped as **Output** (USB-CDC output bits `10..15`) for driving Pmod LEDs, displays, or logic analyzers; supporting bidirectional Pmods (`Inout`) in the future will require corresponding input bit slots in the USB-CDC packet.

## Trademark & Educational Disclaimer

OpenFPGA-ESP is an independent, open-source educational project. It is **not** affiliated with, endorsed by, or sponsored by Digilent Inc., Advanced Micro Devices, Inc. (AMD), Xilinx, Inc., or Espressif Systems. All product names, board designations (such as PYNQ-Z1 and XC7Z020), and trademarks mentioned for pin-compatibility reference belong to their respective owners. No proprietary vendor logos, bitstreams, or IP files are included in this repository.
