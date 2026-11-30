# OpenFPGA-ESP

An open-source, offline-first Windows desktop EDA and hardware-in-the-loop (HIL) platform targeting an ESP32-S3 DevKit (N16R8) paired with an interactive **Virtual Z7-20** target board.

## Architecture

- **Desktop Shell (`ui/`)**: Tauri v2 (Rust backend + React, TypeScript, Tailwind CSS, Monaco Editor).
- **Core Engine (`crates/`)**: Rust-first Cargo workspace:
  - `openfpga-xdc`: XDC constraint parser, Virtual Z7-20 pin map, ESP32-S3 N16R8 DRC validator, physical/virtual arbitration, and USB-CDC telemetry bitmask mapping.
  - `openfpga-sta`: Static Timing Analysis engine *(stub)*.
  - `openfpga-hw`: Hardware flashing, USB-CDC transport, and HIL telemetry *(stub)*.
  - `openfpga-wave`: Waveform parsing and processing *(stub)*.
- **Firmware (`firmware/`)**: ESP-IDF dual-core `cxxrtl` simulation & HIL harness for ESP32-S3 N16R8 *(placeholder)*.

## Virtual Z7-20 Board

The Virtual Z7-20 is a clean-room, open-source virtual target board that is pin-compatible with the Digilent PYNQ-Z1 / AMD Xilinx XC7Z020-1CLG400C peripheral layout (`SW0–SW1`, `BTN0–BTN3`, `LD0–LD3`, `LD4_RGB`, `LD5_RGB`, `sysclk`).

## Trademark & Educational Disclaimer

OpenFPGA-ESP is an independent, open-source educational project. It is **not** affiliated with, endorsed by, or sponsored by Digilent Inc., Advanced Micro Devices, Inc. (AMD), Xilinx, Inc., or Espressif Systems. All product names, board designations (such as PYNQ-Z1 and XC7Z020), and trademarks mentioned for pin-compatibility reference belong to their respective owners. No proprietary vendor logos, bitstreams, or IP files are included in this repository.
