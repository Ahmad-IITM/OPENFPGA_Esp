# OpenFPGA-ESP

An open-source, offline-first Windows desktop EDA and hardware-in-the-loop (HIL) platform targeting **ESP32-S3 DevKit** (`esp32-s3-devkitc-1`) and **ESP32-S2 DevKit** (`esp32-s2-devkitm-1`) paired with an interactive **Virtual Z7-20** target board, plus optional JTAG programming for real FPGAs.

> **[Read the Illustrated User Manual (MANUAL.md)](MANUAL.md)** · **[Download PDF (MANUAL.pdf)](MANUAL.pdf)** for step-by-step workflows, Z7-20 ↔ ESP32 pinout tables, Force Constant/Clock stimulus, and ILA debugging guides.

## Key Features

- **Vivado-Style IDE & Project Manager (`ui/`)**: Tauri v2 + React + TypeScript workspace with Flow Navigator, Sources tree, RTL Schematic viewer, custom right-click context menus, and a detachable Virtual Z7-20 Board window.
- **Multi-Target ESP32 HIL & Serial COM Detection**: Automatic Windows PnP/CIM COM port enumeration, ESP32-S3 / ESP32-S2 model detection & selector, and gated **Flash ESP32** workflow using PlatformIO (`pio`) + CXXRTL simulation firmware.
- **Built-In Toolchain & Isolated Python/PlatformIO Installer**: Offline OSS CAD Suite (Yosys / Icarus Verilog) support plus an isolated Python + PlatformIO installer that detects existing installations and avoids `PYTHONHOME` / `PYTHONPATH` / user-site conflicts.
- **Z7-20 ↔ ESP32 GPIO XDC Mapping (`crates/openfpga-xdc`)**: Single-source-of-truth non-multimedia pinout mapping (`sysclk`, `sw[0..3]`, `btn[0..3]`, `ld[0..3]`, `ld4_r/g/b`, `ld5_r/g/b`, Pmod `jb[0..3]`, `jc[0..3]`) with commented-by-default `.xdc` templates for ESP32-S3 and ESP32-S2 and DRC validation.
- **4-Pane ILA / VLA Waveform & Stimulus Engine (`crates/openfpga-wave`)**:
  - Interactive waveform viewer with Trigger (`T`) and Cursor (`C`) markers, per-signal radix (`HEX | DEC | BIN | UNSIGNED`), and probe picker.
  - Right-click **Force Constant**, **Force Clock**, **Force Pulse / Pattern**, and **Release Force** controls with custom timescale (`1fs`–`1ms`), period, and duration.
  - **Trigger Setup**, **Settings** (`BASIC` / `IMMEDIATE`, sample depth `128`–`8192`, trigger position `0%`–`100%`), **Status**, and **Forces / Stimulus** tabs.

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
The Windows NSIS installer is configured in `ui/src-tauri/tauri.conf.json` with `"installMode": "both"` and `"allowDowngrades": true` so users can choose per-user or per-machine installation and browse to a custom installation directory:

```powershell
npm --prefix ui run build
npm --prefix ui run tauri build -- --bundles nsis
```

## Trademark & Educational Disclaimer

OpenFPGA-ESP is an independent, open-source educational project. It is **not** affiliated with, endorsed by, or sponsored by Digilent Inc., Advanced Micro Devices, Inc. (AMD), Xilinx, Inc., or Espressif Systems. All product names, board designations (such as PYNQ-Z1 and XC7Z020), and trademarks mentioned for pin-compatibility reference belong to their respective owners. No proprietary vendor logos, bitstreams, or IP files are included in this repository.
