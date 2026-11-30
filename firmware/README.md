# OpenFPGA-ESP Firmware

Placeholder directory for the **ESP-IDF** dual-core `cxxrtl` simulation & hardware-in-the-loop (HIL) harness targeting the **ESP32-S3 DevKit (N16R8 — 16MB Flash, 8MB Octal PSRAM)**.

Planned responsibilities:
- Core 0: USB-CDC 60 FPS telemetry packet framing, Virtual Z7-20 input injection (`SW0–SW1`, `BTN0–BTN3`), and output mirroring (`LD0–LD3`, `LD4_RGB`, `LD5_RGB`).
- Core 1: Deterministic `cxxrtl` netlist evaluation loop and physical GPIO sampling/driving.
