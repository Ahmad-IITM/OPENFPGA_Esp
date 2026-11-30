<p align="center">
  <img src="ui/src/assets/brand/openfpga-esp-logo.png" alt="OpenFPGA-ESP Logo" width="420" />
</p>

# OpenFPGA-ESP User Manual

Complete illustrated guide to designing, simulating, constraining, flashing, and debugging FPGA-style digital logic on **ESP32-S3 / ESP32-S2** Hardware-in-the-Loop (HIL) targets and **Real JTAG FPGAs** using **OpenFPGA-ESP**.

---

## Table of Contents

1. [Overview & System Architecture](#1-overview--system-architecture)
2. [Installation & Toolchain Setup](#2-installation--toolchain-setup)
3. [IDE Workspace Tour](#3-ide-workspace-tour)
4. [Step-by-Step Design Workflow](#4-step-by-step-design-workflow)
5. [Virtual Z7-20 Board & XDC Pinout Reference](#5-virtual-z7-20-board--xdc-pinout-reference)
6. [ESP32-S3 / ESP32-S2 HIL Flashing & Live Control](#6-esp32-s3--esp32-s2-hil-flashing--live-control)
7. [4-Pane ILA / VLA Waveform & Force Stimulus Guide](#7-4-pane-ila--vla-waveform--force-stimulus-guide)
8. [Real FPGA JTAG Programming](#8-real-fpga-jtag-programming)
9. [Troubleshooting](#9-troubleshooting)

---

## 1. Overview & System Architecture

OpenFPGA-ESP pairs a Vivado-style Windows desktop IDE with an offline-first Rust EDA engine (`openfpga-xdc`, `openfpga-sta`, `openfpga-wave`, `openfpga-hw`, `openfpga-toolchain`) so you can write **SystemVerilog / Verilog / VHDL**, run **Yosys** synthesis & static timing analysis, simulate with **Icarus Verilog** or **Force Stimulus**, and execute your RTL cycle-accurately on an **ESP32-S3** or **ESP32-S2** via **CXXRTL**.

```mermaid
flowchart LR
    subgraph IDE["OpenFPGA-ESP Desktop IDE (Tauri + React)"]
        HDL["HDL / Testbench / XDC"]
        SIM["Waveform & Force Stimulus"]
        VBOARD["Virtual Z7-20 Board"]
    end

    subgraph RUST["Rust Core Engine"]
        STA["openfpga-sta (Yosys + STA + CXXRTL)"]
        XDC["openfpga-xdc (Pin Map + DRC)"]
        WAVE["openfpga-wave (VCD + ILA + Forces)"]
        HW["openfpga-hw (PIO Flash + USB-CDC + JTAG)"]
    end

    subgraph TARGET["Hardware Targets"]
        ESP["ESP32-S3 / ESP32-S2 HIL (USB-CDC COBS+CRC16)"]
        FPGA["Real FPGA (openFPGALoader JTAG)"]
    end

    HDL --> STA
    HDL --> XDC
    STA --> HW
    XDC --> HW
    WAVE <--> SIM
    HW <-->|Telemetry & ILA| VBOARD
    HW -->|PlatformIO Flash| ESP
    HW -->|JTAG Bitstream| FPGA
```

---

## 2. Installation & Toolchain Setup

### 2.1 Installing OpenFPGA-ESP (Windows NSIS)
1. Download `OpenFPGA-ESP_0.1.0-alpha.1_x64-setup.exe` from the GitHub Releases page.
2. Run the installer:
   - Choose **Install for anyone using this computer** or **Install just for me** (`installMode: both`).
   - Click **Browse...** to select any custom installation folder (e.g., `D:\Tools\OpenFPGA-ESP`).
3. Launch **OpenFPGA-ESP** from the Start Menu or Desktop shortcut.

### 2.2 Installing Yosys / OSS CAD Suite
1. Click **Install / Import Toolchain** in the Start Page or Top Bar (`Wrench` icon).
2. Either **Import Offline Archive** (`.zip` / `.tar.xz` of OSS CAD Suite) or download the toolchain bundle.
3. Once verified, the top bar pill turns green: **`Yosys Ready`**.

### 2.3 Isolated Python & PlatformIO (`pio`) Setup
When flashing an ESP32-S3 or ESP32-S2, OpenFPGA-ESP resolves `pio.exe` automatically across:
- System `PATH`
- `%USERPROFILE%\.platformio\penv\Scripts\pio.exe`
- Standard Python `Scripts\pio.exe`

If no `pio` installation is found (or if you want an isolated install that does not conflict with existing Python setups):
1. Open the **Toolchain / PlatformIO** modal.
2. If an existing `pio` or `.platformio` directory is detected, choose **Use Existing**, **Isolate in App Toolchain Dir**, or **Clean / Reinstall**.
3. OpenFPGA-ESP automatically strips stale `PYTHONHOME` / `PYTHONPATH`, sets `PYTHONNOUSERSITE=1` and `PYTHONUTF8=1`, and isolates PlatformIO inside `%LOCALAPPDATA%\OpenFPGA-ESP\toolchains\platformio`.

---

## 3. IDE Workspace Tour

The IDE follows a **Vivado 2022.2** 4-pane layout:

```text
+---------------------------------------------------------------------------------------------------+
| [File v] [Chip OpenFpga-Esp] [Project] [Yosys Ready] [Target v] | [COM5 v] [ESP32-S3 v] [Flash]  |
+--------------------+--------------------+---------------------------------------------------------+
| FLOW NAVIGATOR     | SOURCES            | [my_counter.sv] [Testbench] [XDC] [Schematic] [Wave/ILA]|
|                    |                    |---------------------------------------------------------|
| > PROJECT MANAGER  | v Design Sources   |                                                         |
|   Settings         |   my_counter.sv TOP|                                                         |
|   Add Sources      | v Constraints      |            CENTER WORKSPACE EDITOR / VIEWER             |
| > SIMULATION       |   z720_s3.xdc      |     (HDL Code / RTL Schematic / 4-Pane Waveform & ILA)  |
|   Run Behavioral   | v Simulation       |                                                         |
| > RTL ANALYSIS     |   tb_counter.sv    |                                                         |
|   Elaborate        |--------------------+---------------------------------------------------------|
| > SYNTHESIS        | SOURCE PROPERTIES  | Tcl Console | Messages (0E/0W) | Log | Reports | Runs     |
|   Synth & STA      | Name / Type / Path |---------------------------------------------------------|
| > PROGRAM & DEBUG  |                    |               ENGINEERING DRAWER OUTPUT                 |
+--------------------+--------------------+---------------------------------------------------------+
```

- **Top Status Bar:** Project menu, Toolchain status, Target mode (`ESP32 HIL` vs `Real FPGA`), COM port scanner + refresh, ESP model selector (`ESP32-S3 DevKit` / `ESP32-S2 DevKit`), `Mock` toggle, `Connect`, `Flash ESP32`, `Virtual Board`, and Layout presets.
- **Flow Navigator (Left):** One-click access to Project creation, Behavioral Simulation, RTL Elaboration, Synthesis & STA, Virtual Board, ILA/VLA Debug, and JTAG Programming.
- **Sources & Properties (Left-Center):** Manage Design, Constraint (`.xdc`), and Simulation sources; right-click any source for context actions.
- **Center Workspace:** Tabbed view for HDL Editor, Testbench Editor, XDC Editor, Interactive RTL Schematic, 4-Pane Waveform/ILA Dashboard, and Project Summary.
- **Engineering Drawer (Bottom):** Tcl Console, DRC/STA Messages, Timestamped Logs, Reports, and Design Runs.

---

## 4. Step-by-Step Design Workflow

```mermaid
flowchart TD
    A["1. New or Open Project"] --> B["2. Add Sources (.sv / .v / .vhd / .xdc)"]
    B --> C["3. Uncomment Needed Pins in .xdc & Validate DRC"]
    C --> D["4. Elaborate (RTL Schematic) & Synth/STA"]
    D --> E{"Choose Verification Path"}
    E -->|Software Sim| F["5a. Run Behavioral Sim or Force Stimulus"]
    E -->|ESP32 HIL| G["5b. Select COM Port & Model -> Flash ESP32"]
    E -->|Real FPGA| H["5c. Connect JTAG & Program Bitstream"]
    G --> I["6. Connect -> Virtual Z7-20 Board & ILA Debug"]
```

1. **Create a Project:** On the Start Page (or `File -> New Project...`), enter a project name, folder, and top module (e.g. `my_counter`).
2. **Add Sources (`+`):** Add Design Sources (`.sv`, `.v`, `.vhd`), Simulation Testbenches, or Constraint files (`.xdc` for **ESP32-S3** or **ESP32-S2**).
3. **Edit & Validate `.xdc`:** Uncomment only the pins your top module uses, then click **Validate XDC** to check for pin conflicts, strapping pin warnings, or missing bindings.
4. **Elaborate & Synth/STA:**
   - Click **Elaborate** to inspect the interactive **RTL Schematic**.
   - Click **Synth & STA** to run Yosys synthesis and view LUT/FF/BRAM/DSP utilization and WNS/TNS timing reports in **Reports** / **Messages**.
5. **Simulate:** Click **Run Sim** to run Icarus Verilog + testbench and load the resulting VCD into **Waveform / ILA**, or use **Force Stimulus** directly without writing a testbench.

---

## 5. Virtual Z7-20 Board & XDC Pinout Reference

<p align="center">
  <img src="ui/public/board-z720.png" alt="Virtual Z7-20 Board" width="520" />
</p>

All `.xdc` templates generated by **Add Sources** include **commented-out (`#`)** constraints by default. Removing the `#` activates a pin binding and enables hardware LED/GPIO drive for that signal.

| Virtual Board Control | Z7-20 Package Pin | ESP32-S3 GPIO | Direction | USB-CDC Bit Index |
| :--- | :---: | :---: | :---: | :---: |
| `sysclk` | `H16` | `GPIO18` | Clock | — |
| `sw[0]` | `M20` | `GPIO01` | Input | Input bit `0` |
| `sw[1]` | `M19` | `GPIO02` | Input | Input bit `1` |
| `btn[0]` | `D19` | `GPIO04` | Input | Input bit `2` |
| `btn[1]` | `D20` | `GPIO05` | Input | Input bit `3` |
| `btn[2]` | `L20` | `GPIO06` | Input | Input bit `4` |
| `btn[3]` | `L19` | `GPIO07` | Input | Input bit `5` |
| `ld[0]` | `R14` | `GPIO08` | Output | Output bit `0` |
| `ld[1]` | `P14` | `GPIO09` | Output | Output bit `1` |
| `ld[2]` | `N16` | `GPIO10` | Output | Output bit `2` |
| `ld[3]` | `M14` | `GPIO11` | Output | Output bit `3` |
| `ld4_r` / `ld4_g` / `ld4_b` | `N15` / `G17` / `L15` | `GPIO12` / `GPIO13` / `GPIO14` | Output | Output bits `4..6` |
| `ld5_r` / `ld5_g` / `ld5_b` | `M15` / `L14` / `G14` | `GPIO15` / `GPIO16` / `GPIO17` | Output | Output bits `7..9` |
| `ja[0..3]` (Pmod JA) | `Y18`, `Y19`, `Y16`, `Y17` | `GPIO21`, `GPIO38`, `GPIO39`, `GPIO40` | Output | Output bits `10..13` |
| `jb[0..1]` (Pmod JB) | `W14`, `Y14` | `GPIO41`, `GPIO42` | Output | Output bits `14..15` |

> **Hardware & GPIO Notes:**
> - **Multimedia Exclusion:** HDMI, audio codec/I2S, Ethernet, USB OTG, and SD card are intentionally excluded so every mapped GPIO is unique and safe.
> - **JTAG Pins (`GPIO39–GPIO42` / `ja[2..3]`, `jb[0..1]`):** On ESP32-S3 DevKits, `GPIO39–GPIO42` default to JTAG (`MTCK`, `MTDO`, `MTDI`, `MTMS`). Firmware explicitly calls `gpio_reset_pin()` before configuring them as digital outputs—do **not** use external JTAG debugging on `GPIO39–GPIO42` simultaneously.
> - **System Clock (`GPIO18` / `sysclk`):** Because CXXRTL/HIL steps the clock in software (`Design::step()`), `GPIO18` is an optional software clock/tick output indicator rather than a 125 MHz hardware clock input.
> - **Pmod Direction (`ja[0..3]`, `jb[0..1]`):** Currently mapped as **Output** (USB-CDC output bits `10..15`) for driving Pmod LEDs, displays, or logic analyzers. Future bidirectional (`Inout`) Pmod support will require corresponding input bit slots in the USB-CDC packet.

**Example `.xdc` snippet (uncommented lines are active):**
```tcl
# SYSCLK | Z7-20 Pin: H16 | ESP32-S3 GPIO: GPIO18
set_property -dict { PACKAGE_PIN H16 IOSTANDARD LVCMOS33 } [get_ports { sysclk }];
create_clock -add -name sys_clk_pin -period 8.00 -waveform {0 4} [get_ports { sysclk }];

# BTN0 | Z7-20 Pin: D19 | ESP32-S3 GPIO: GPIO04
set_property -dict { PACKAGE_PIN D19 IOSTANDARD LVCMOS33 } [get_ports { btn[0] }];

# LD0 | Z7-20 Pin: R14 | ESP32-S3 GPIO: GPIO08
set_property -dict { PACKAGE_PIN R14 IOSTANDARD LVCMOS33 } [get_ports { ld[0] }];
```

---

## 6. ESP32-S3 / ESP32-S2 HIL Flashing & Live Control

1. **Plug in your ESP32-S3 or ESP32-S2** over USB.
2. Click the **Refresh** icon next to the COM port dropdown in the Top Status Bar:
   - OpenFPGA-ESP enumerates Windows PnP/CIM serial ports and detects ESP32 USB JTAG/Serial, CP210x, CH340, and FTDI adapters.
   - If a native USB descriptor identifies **ESP32-S2** or **ESP32-S3**, the board selector updates automatically; otherwise choose `ESP32-S3 DevKit` (`esp32-s3-devkitc-1`) or `ESP32-S2 DevKit` (`esp32-s2-devkitm-1`).
   - The **Flash ESP32** button stays disabled until a valid ESP32 / USB-UART port is detected and selected.
3. Click **Flash ESP32**:
   - Generates `pin_map.h` + `design_cxxrtl.cpp` from your HDL/XDC, updates `platformio.ini` for the selected board, and runs `pio run -t upload --upload-port <COMx>`.
4. Click **Connect** (or enable **Mock** to test without hardware) and click **Virtual Board** to open the interactive Z7-20 window and toggle `SW0–SW1` / `BTN0–BTN3` while watching `LD0–LD3` and RGB LEDs update in real time.

---

## 7. 4-Pane ILA / VLA Waveform & Force Stimulus Guide

Open the **Waveform / ILA** tab in the center workspace to inspect simulation VCDs, HIL ILA captures, or forced stimulus waveforms.

```mermaid
flowchart LR
    P["Pre-Trigger Ring Buffer"] --> M{"Trigger Match? (Edge / == / != / >= / <=)"}
    M -->|No| P
    M -->|Yes (T)| POST["Post-Trigger Capture"]
    POST --> W["Waveform Viewer (T & C Markers)"]
```

### 7.1 Waveform Viewer & Markers
- **Signal Table (Left):** Shows Signal name, Bit Width (`W`), active **Force** badge (`CLK 10`, `CONST 1`, `PULSE`, `PAT`), per-signal **Radix** (`HEX | DEC | BIN | UNSIGNED`), **Value @ Cursor (`@ C`)**, and **Value @ Trigger (`@ T`)**.
- **Waveform Canvas (Right):**
  - **Orange Dashed Line (`T`):** Trigger position.
  - **Blue Solid Line (`C`):** Click anywhere on the waveform canvas to move the cursor and read exact `Sample #`, `Time`, and `Δt` from trigger.
  - Use **Zoom In / Out / Fit**, **Jump T**, **Jump C**, and **Probes** to customize visible signals.

### 7.2 Forcing Constants, Clocks, Pulses & Patterns
Right-click any signal row in the Waveform Viewer (or open the **Forces / Stimulus** tab and click **+ Add Force**):
- **Force Constant...**: Drive a signal to a static `BIN`, `HEX`, `DEC`, or `UNSIGNED` value with automatic bit-width truncation preview and optional start/duration window.
- **Force Clock...**: Drive a periodic square wave with configurable **Period**, **Duty Cycle (%)**, **Initial Level (`0`/`1`)**, **Phase Delay**, and optional **Stop Time** (live MHz + High/Low width readout).
- **Force Pulse / Pattern...**: Drive a single timed pulse or a repeating/one-shot sequence of values at a given step period.
- **Release Force / Release All Forces**: Remove overrides individually or all at once.
- Click **Simulate Forces** (or **Apply & Simulate Forces**) to generate and display the resulting waveform immediately.

### 7.3 Bottom 4-Tab ILA Dashboard
- **Trigger Setup - hw_ila_0:** Choose Trigger Probe, Operator (`Rising Edge`, `Falling Edge`, `Any Edge`, `==`, `!=`, `>=`, `<=`), Radix, Compare Value, and click **Run Trigger** (arms hardware ILA) or **Run Trigger Immediate** (captures immediately).
- **Settings - hw_ila_0:** Configure Capture Mode (`BASIC` / `IMMEDIATE`), Sample Depth (`128`–`8192`), **Trigger Position (`0%`–`100%`)** slider with live pre/post sample counts, Timescale (`1fs`–`1ms`), Default Period, and Capture Duration.
- **Status - hw_ila_0:** Displays core state (`Idle`, `Armed`, `Triggered`, `No Capture`), active hardware target, sample count, trigger index, and data source.
- **Forces / Stimulus:** Table of all active forces with one-click **Release** and **Simulate Forces**.

---

## 8. Real FPGA JTAG Programming

1. Switch the Top Bar target dropdown from **ESP32 HIL** to **Real FPGA**.
2. Click **Connect Real FPGA (JTAG)** in the Flow Navigator.
3. Click **Detect JTAG Devices** (`openFPGALoader --detect`) to list connected boards/cables.
4. Select your `.bit` bitstream path, optionally toggle **Write Flash**, and click **Program FPGA**.

---

## 9. Troubleshooting

| Issue | Resolution |
| :--- | :--- |
| **Flash ESP32 button is disabled** | Ensure an ESP32 or USB-UART bridge (`CP210x`, `CH340`, `FTDI`, `USB JTAG/serial`) is connected and click the Refresh icon next to the COM dropdown. |
| **Python `ModuleNotFoundError: No module named 'encodings'` during PlatformIO install** | Use the built-in isolated installer in the Toolchain modal; it strips `PYTHONHOME` / `PYTHONPATH` and skips incompatible third-party `python.exe` binaries. |
| **XDC DRC reports duplicate or locked pin errors** | Ensure only needed pin lines are uncommented (`#` removed) and no two ports share the same `PACKAGE_PIN`. |
| **No waveform visible in Waveform / ILA** | Click **Run Trigger Immediate**, **Run Sim**, or add a Force Clock/Constant and click **Simulate Forces**. |
