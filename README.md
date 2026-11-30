# OpenFPGA-ESP

An open-source, offline-first Windows desktop EDA and hardware-in-the-loop (HIL) platform targeting **ESP32-S3 DevKit** (`esp32-s3-devkitc-1`) and **ESP32-S2 DevKit** (`esp32-s2-devkitm-1`) paired with an interactive **Virtual Z7-20** target board, plus optional JTAG programming for real FPGAs.

> **[Read the Illustrated User Manual (MANUAL.md)](MANUAL.md)** · **[Download PDF (MANUAL.pdf)](MANUAL.pdf)** for step-by-step workflows, Z7-20 ↔ ESP32 pinout tables, Force Constant/Clock stimulus, and ILA debugging guides.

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
