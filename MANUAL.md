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
9. [NXP FRDM-MCXA156 Setup & Pin Mapping](#9-nxp-frdm-mcxa156-setup--pin-mapping)
10. [Troubleshooting](#10-troubleshooting)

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

### 2.1 Installing & Uninstalling OpenFPGA-ESP (Windows NSIS)
1. Download `OpenFPGA-ESP_0.1.0-alpha.1_x64-setup.exe` from the GitHub Releases page.
2. Run the installer:
   - Choose **Install for anyone using this computer** or **Install just for me** (`installMode: both`).
   - Click **Browse...** to select any custom installation folder (e.g., `D:\Tools\OpenFPGA-ESP`).
3. **Uninstalling:** The uninstaller includes an optional **"Delete downloaded Yosys, GHDL, and PlatformIO toolchain files"** checkbox (unchecked by default) so your downloaded toolchains are preserved unless you explicitly choose to remove them.
4. Launch **OpenFPGA-ESP** from the Start Menu or Desktop shortcut.

### 2.2 Installing Yosys / OSS CAD Suite & GHDL (VHDL)
1. Click **Install / Import Toolchain** in the Start Page or Top Bar (`Wrench` icon).
2. Either **Import Offline Archive** (`.zip` / `.tgz` of OSS CAD Suite) or download the toolchain bundle until the pill turns green (**`Yosys Ready`**).
3. For **VHDL (`.vhd` / `.vhdl`)** elaboration, synthesis, and simulation, use the **VHDL Support (GHDL Standalone CLI)** section inside the same modal (`latest` or a custom `.zip` URL) and click **Install GHDL**.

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
- **Center Workspace:** Tabbed view for the syntax-highlighted Vivado-style Code Editor (`.vhd`, `.v`, `.sv`, `.xdc` with inline error/warning line highlights), Interactive RTL Schematic, 4-Pane Waveform/ILA Dashboard (with **Fill Screen** mode and drag-resizable panes), and Project Summary. Use **Layout Selector -> Reset Layout** in the top bar anytime to restore default pane sizes.
- **Engineering Drawer (Bottom):** Tcl Console, clickable **Messages** (click any `file:line` badge to jump straight to that line in the editor), Timestamped Logs, Reports, and Design Runs.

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

### 5.1 Z7-20 ↔ ESP32-S3 N16R8 (`esp32-s3-devkitc-1`)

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

### 5.2 Z7-20 ↔ ESP32-S2 DevKit (`esp32-s2-devkitm-1`)

| Virtual Board Control | Z7-20 Package Pin | ESP32-S2 GPIO | Direction | USB-CDC Bit Index |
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

*(Native USB OTG `GPIO19`/`GPIO20` and Flash/PSRAM `GPIO26–GPIO37` are reserved and excluded.)*

### 5.3 Z7-20 ↔ NXP FRDM-MCXA156 (`MCXA156VLL`)

| Virtual Board Control | Z7-20 Package Pin | FRDM-MCXA156 Pin | Direction | Notes |
| :--- | :---: | :---: | :---: | :--- |
| `sysclk` | `H16` | `P3_1` | Clock | Optional clock/tick indicator output |
| `sw[0]` | `M20` | `P1_8` | Input | Arduino D0 / GPIO input |
| `sw[1]` | `M19` | `P1_9` | Input | Arduino D1 / GPIO input |
| `btn[0]` | `D19` | `P1_7` | Input | On-board SW2 push button (active-low normalized in HAL) |
| `btn[1]` | `D20` | `P3_29` | Input | On-board SW3 push button (active-low normalized in HAL) |
| `btn[2]` | `L20` | `P1_4` | Input | GPIO input |
| `btn[3]` | `L19` | `P1_5` | Input | GPIO input |
| `ld[0]` | `R14` | `P2_0` | Output | GPIO output |
| `ld[1]` | `P14` | `P2_1` | Output | GPIO output |
| `ld[2]` | `N16` | `P2_2` | Output | GPIO output |
| `ld[3]` | `M14` | `P2_3` | Output | GPIO output |
| `ld4_r` / `ld4_g` / `ld4_b` | `N15` / `G17` / `L15` | `P3_12` / `P3_13` / `P3_0` | Output | On-board RGB LED (active-low normalized in HAL) |
| `ld5_r` / `ld5_g` / `ld5_b` | `M15` / `L14` / `G14` | `P2_4` / `P2_5` / `P2_6` | Output | GPIO outputs |
| `ja[0..3]` (Pmod JA) | `Y18`, `Y19`, `Y16`, `Y17` | `P2_12`, `P2_13`, `P2_16`, `P2_17` | Output | Pmod JA outputs |
| `jb[0..1]` (Pmod JB) | `W14`, `Y14` | `P3_14`, `P3_15` | Output | Pmod JB outputs |

*(SWD `P0_0`/`P0_1` and LPUART0 MCU-Link VCOM `P0_2`/`P0_3` are reserved and excluded.)*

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

### 7.1 Waveform Viewer, Fill Screen & Markers
- **Auto-Populated Code Probes & Source Badges:** All ports and internal signals from your HDL file are loaded automatically with source badges (`PIN GPIOx`, `VIRTUAL / FORCED`, or `INTERNAL NET`).
- **Signal Table (Left):** Shows Signal name, Bit Width (`W`), Source badge, inline **Force** dropdown (`0`/`1` or `0`–`F`), per-signal **Radix** (`HEX | SDEC | BIN | UNS | ASC`), **Value @ Cursor (`@ C`)**, and **Value @ Trigger (`@ T`)**.
- **Black & Green Waveform Canvas (Right):**
  - **Red Dashed Line (`T`):** Trigger position.
  - **Cyan Solid Line (`C`):** Click anywhere on the waveform canvas to move the cursor and read exact `Sample #`, `Time`, and `Δt` from trigger.
  - Right-click any trace on the canvas for **Waveform Style** (`Digital Step`, `Analog Step`, `Analog Linear`), **Radix**, **Trace Color Accent** (`Green`, `Cyan`, `Amber`, `Magenta`), and quick trigger/zoom actions.
  - Click **Fill Screen** (`Esc` to exit) to expand the waveform viewer across the entire window.

### 7.2 Incremental Simulation (`Run +Duration`), `Restart (t=0)` & Forces
- **Inline & Modal Forces:** Use the inline **Force** dropdown (`0`/`1` or `0`–`F`) or right-click any signal row for **Force Constant**, **Force Clock**, **Force Pulse / Pattern**, **Input Source Mode (HIL)**, and **Release Force**.
- **HDL Output Evaluation:** When forcing inputs (such as `a` and `b`), combinational HDL outputs (such as `c <= a and b;` or `assign c = a & b;`) are automatically evaluated and plotted.
- **Incremental Runs:** Click **`Run +<duration>`** to advance the simulation ahead of the previous waveform, or click **`Restart (t=0)`** to clear and start fresh from `0`.

### 7.3 Unified VLA / HLA & Bottom Resizable Control Deck (`hw_ila_0`)
- **VLA vs HLA (1–1024 Samples):** **VLA** runs in software anytime; **HLA** unlocks automatically when an ESP32-S3 or ESP32-S2 is detected, capturing `64`–`1024` samples (`MAX_ILA_SAMPLES = 1024`, trigger index `0..1023`) from the ESP32 CXXRTL ring buffer.
- **Resizable Split Deck:** Drag the splitters between **`Trigger Setup - hw_ila_0`**, **`Settings - hw_ila_0`**, and **`Status - hw_ila_0`** (or collapse/expand each pane), or switch to **`Forces / Stimulus`** to manage active drivers.

---

## 8. Real FPGA JTAG Programming

1. Switch the Top Bar target dropdown from **ESP32 HIL** to **Real FPGA**.
2. Click **Connect Real FPGA (JTAG)** in the Flow Navigator.
3. Click **Detect JTAG Devices** (`openFPGALoader --detect`) to list connected boards/cables.
4. Select your `.bit` bitstream path, optionally toggle **Write Flash**, and click **Program FPGA**.

---

## 9. NXP FRDM-MCXA156 Setup & Pin Mapping

OpenFPGA-ESP **v1.1.0** adds full support for the **NXP FRDM-MCXA156** (`MCXA156VLL`, ARM Cortex-M33 @ 96 MHz, 1 MB Flash, 128 KB SRAM) alongside ESP32-S3 and ESP32-S2:

1. **MCU-Link Detection (`VID 0x1FC9`)**: Connect the FRDM-MCXA156 MCU-Link USB port. OpenFPGA-ESP automatically detects the **MCU-Link VCom Port** (`VID 0x1FC9`, `CMSIS-DAP`, `MCXA156`) and selects **NXP FRDM-MCXA156** in the board dropdown.
2. **Commented `.xdc` Activation**: Create a constraints file using the **`NXP FRDM-MCXA156 (Z7-20 Pins + Port/Pin Comments)`** preset. All lines start commented out (`#`)—uncomment only the Z7-20 pins your design uses (`P0_0`/`P0_1` SWD and `P0_2`/`P0_3` LPUART0 VCOM are excluded):
   - `sysclk` (`H16`) → `P3_1` | `sw[0..1]` (`M20`, `M19`) → `P1_8`, `P1_9`
   - `btn[0..1]` (`D19`, `D20`) → `P1_7` (SW2), `P3_29` (SW3, active-low normalized in HAL) | `btn[2..3]` (`L20`, `L19`) → `P1_4`, `P1_5`
   - `ld[0..3]` (`R14`, `P14`, `N16`, `M14`) → `P2_0`–`P2_3` | `ld4_r/g/b` (`N15`, `G17`, `L15`) → `P3_12`, `P3_13`, `P3_0` (on-board RGB, active-low normalized)
   - `ld5_r/g/b` (`M15`, `L14`, `G14`) → `P2_4`–`P2_6` | `ja[0..3]` → `P2_12`, `P2_13`, `P2_16`, `P2_17` | `jb[0..1]` → `P3_14`, `P3_15`
3. **Mixed Physical + Virtual Inputs & Mirrored Outputs**: Uncommented inputs read physical FRDM-MCXA156 pins (`HW_INPUT_MASK`), while commented/unmapped or unlocked inputs (`Unlock` toggle in **Mock HIL** mixed mode) read from the Virtual Z7-20 Board (`virtual_override_mask`). Physical LEDs (`HW_OUTPUT_MASK`), Virtual Board LEDs, and the 1024-sample SRAM HLA buffer mirror the exact same `out_word`.
4. **Flashing & 1024-Sample HLA/VLA**: Click **Flash Target** (requires `arm-none-eabi-g++` + `pyocd` / NXP `LinkServer`, or PlatformIO Zephyr) and run **HLA** captures up to **1024 samples** (`ILA_PROBES`, `ILA_CFG`, `ILA_ARM`, `ILA_IMM`, `ILA_DUMP`) in MCXA156's 128 KB SRAM with zero external wiring.

---

## 10. Troubleshooting

| Issue | Resolution |
| :--- | :--- |
| **Flash ESP32 button is disabled** | Ensure an ESP32 or USB-UART bridge (`CP210x`, `CH340`, `FTDI`, `USB JTAG/serial`) is connected and click the Refresh icon next to the COM dropdown. |
| **Python `ModuleNotFoundError: No module named 'encodings'` during PlatformIO install** | Use the built-in isolated installer in the Toolchain modal; it strips `PYTHONHOME` / `PYTHONPATH` and skips incompatible third-party `python.exe` binaries. |
| **XDC DRC reports duplicate or locked pin errors** | Ensure only needed pin lines are uncommented (`#` removed) and no two ports share the same `PACKAGE_PIN`. |
| **No waveform visible in Waveform / ILA** | Click **Run Trigger Immediate**, **Run Sim**, or add a Force Clock/Constant and click **Simulate Forces**. |
