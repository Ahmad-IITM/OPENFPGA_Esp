mod host_accel;
mod mock_hil;
mod project;
mod serial_ports;

use mock_hil::{MockHilDeviceStream, MockProjectContext};
use project::{
    add_project_file_on_disk, create_project_on_disk, open_project_from_disk,
    save_project_file_on_disk, set_top_module_on_disk, ProjectManifest, ProjectState,
};
use serial_ports::{scan_serial_ports_windows, DetectedSerialPort};
use openfpga_hw::transport::AsciiHilEvent;
use openfpga_hw::{
    apply_input_arbitration, check_pio_toolchain as hw_check_pio, detect_jtag_devices,
    install_pio_toolchain as hw_install_pio, install_pio_with_python_exe,
    install_python_from_installer, isolated_pio_core_dir, list_esp32_s3_ports,
    program_fpga_bitstream, run_esp32_flash, run_frdm_mcxa156_flash_with_paths, ClockControl,
    DeviceTelemetryFrame, EspModel,
    EspPortInfo, FpgaDetectResult, HilSession, HostInputFrame, PioStatus,
};
use openfpga_sta::{
    generate_pin_map_header, parse_rtl_json, parse_yosys_json, run_sta, run_sta_with_xdc,
    select_module, RtlGraph, StaReport, YosysConfig, YosysRunner,
};
use openfpga_toolchain::{
    check_arm_toolchain as tc_check_arm, check_oss_cad_suite, default_managed_root,
    delete_arm_toolchain as tc_delete_arm, delete_ghdl_toolchain as tc_delete_ghdl,
    delete_pyocd as tc_delete_pyocd, delete_yosys_toolchain as tc_delete_yosys,
    download_and_install_ghdl, download_and_install_oss_cad_suite, download_binary_file,
    import_offline_archive, install_arm_toolchain as tc_install_arm,
    install_pyocd_only as tc_install_pyocd, resolve_ghdl_path, resolve_yosys_path,
    ArmToolchainStatus, ToolchainStatus,
};
use openfpga_wave::{
    evaluate_hdl_outputs_for_forces, generate_forced_stimulus_vcd, run_testbench_with_tools,
    IlaCaptureBuffer, IlaConfig, SimulationConfig, SimulationResult, WaveformData,
};
use openfpga_xdc::{validate_xdc_with_mode, DrcReport, TargetMode};
use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use tauri::{AppHandle, Emitter, State, Window};

#[derive(Default)]
pub struct AppState {
    pub active_drc: Option<DrcReport>,
    pub active_sta: Option<StaReport>,
    pub active_top_module: String,
    pub active_hdl_source: String,
    pub active_file_ext: String,
    pub target_mode: String,
    pub mock_mode: bool,
    pub custom_arm_bin_dir: Option<String>,
    pub virtual_override_mask: u16,
    pub hil_session: Option<HilSession>,
    pub telemetry_task: Option<tauri::async_runtime::JoinHandle<()>>,
    pub input_seq: u16,
    pub ila_buffer: IlaCaptureBuffer,
    pub mock_context: Arc<Mutex<MockProjectContext>>,
    pub host_accel: host_accel::HostAccelState,
}

fn sync_mock_context(guard: &AppState, bump_generation: bool) {
    if let Ok(mut ctx) = guard.mock_context.lock() {
        let next_gen = if bump_generation {
            ctx.generation.wrapping_add(1)
        } else {
            ctx.generation
        };
        *ctx = MockProjectContext::from_drc(
            guard.active_drc.as_ref(),
            &guard.active_top_module,
            &guard.active_hdl_source,
            &guard.active_file_ext,
            next_gen,
        );
    }
}

fn emit_zero_telemetry(app: &AppHandle) {
    let zero = DeviceTelemetryFrame {
        seq: 0,
        outputs_mask: 0,
        physical_inputs_mask: 0,
        sim_cycles: 0,
        status_flags: 0,
    };
    let _ = app.emit("hil-telemetry", &zero);
}

pub type SharedState = Arc<Mutex<AppState>>;

#[tauri::command]
fn get_toolchain_status() -> ToolchainStatus {
    let root = default_managed_root();
    match check_oss_cad_suite(&root) {
        ready @ ToolchainStatus::Ready { .. } => ready,
        ToolchainStatus::NotInstalled => match resolve_yosys_path(&root) {
            Some(yosys_path) => {
                let root_dir = yosys_path
                    .parent()
                    .and_then(|bin| bin.parent())
                    .unwrap_or(&root)
                    .to_path_buf();
                ToolchainStatus::Ready {
                    root_dir,
                    yosys_path,
                }
            }
            None => ToolchainStatus::NotInstalled,
        },
    }
}

#[tauri::command]
async fn install_toolchain_from_url(
    window: Window,
    url: String,
) -> Result<ToolchainStatus, String> {
    let root = default_managed_root();
    let yosys_path = download_and_install_oss_cad_suite(&root, &url, move |progress| {
        let _ = window.emit("toolchain-progress", &progress);
    })
    .await
    .map_err(|e| e.to_string())?;

    let root_dir = yosys_path
        .parent()
        .and_then(|bin| bin.parent())
        .unwrap_or(&root)
        .to_path_buf();

    Ok(ToolchainStatus::Ready {
        root_dir,
        yosys_path,
    })
}

#[tauri::command]
async fn import_offline_toolchain(
    window: Window,
    archive_path: String,
) -> Result<ToolchainStatus, String> {
    let root = default_managed_root();
    let yosys_path = import_offline_archive(&root, PathBuf::from(&archive_path).as_path(), move |progress| {
        let _ = window.emit("toolchain-progress", &progress);
    })
    .await
    .map_err(|e| e.to_string())?;

    let root_dir = yosys_path
        .parent()
        .and_then(|bin| bin.parent())
        .unwrap_or(&root)
        .to_path_buf();

    Ok(ToolchainStatus::Ready {
        root_dir,
        yosys_path,
    })
}

#[tauri::command]
fn check_ghdl_toolchain() -> Option<String> {
    resolve_ghdl_path(&default_managed_root()).map(|p| p.to_string_lossy().into_owned())
}

#[tauri::command]
async fn install_ghdl_from_url(window: Window, url: String) -> Result<String, String> {
    let root = default_managed_root();
    let ghdl_path = download_and_install_ghdl(&root, &url, move |progress| {
        let _ = window.emit("toolchain-progress", &progress);
    })
    .await
    .map_err(|e| e.to_string())?;
    Ok(ghdl_path.to_string_lossy().into_owned())
}

#[tauri::command]
fn check_arm_toolchain(state: State<'_, SharedState>) -> Result<ArmToolchainStatus, String> {
    let custom = state
        .lock()
        .map_err(|e| e.to_string())?
        .custom_arm_bin_dir
        .clone();
    Ok(tc_check_arm(&default_managed_root(), custom.as_deref()))
}

#[tauri::command]
fn set_arm_toolchain_path(
    state: State<'_, SharedState>,
    path: Option<String>,
) -> Result<ArmToolchainStatus, String> {
    let clean = path
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty());
    let mut guard = state.lock().map_err(|e| e.to_string())?;
    guard.custom_arm_bin_dir = clean.clone();
    Ok(tc_check_arm(&default_managed_root(), clean.as_deref()))
}

#[tauri::command]
async fn install_arm_toolchain(
    window: Window,
    state: State<'_, SharedState>,
    source: Option<String>,
) -> Result<ArmToolchainStatus, String> {
    let root = default_managed_root();
    let w_prog = window.clone();
    let w_log = window.clone();
    let status = tc_install_arm(
        &root,
        source.as_deref(),
        move |progress| {
            let _ = w_prog.emit("toolchain-progress", &progress);
        },
        move |line| {
            let _ = w_log.emit("flash-log", &line);
        },
    )
    .await
    .map_err(|e| e.to_string())?;

    if let Some(ref gpp) = status.arm_gcc_path {
        if let Some(bin_dir) = std::path::Path::new(gpp).parent() {
            if let Ok(mut guard) = state.lock() {
                guard.custom_arm_bin_dir = Some(bin_dir.to_string_lossy().into_owned());
            }
        }
    }
    Ok(status)
}

#[tauri::command]
async fn install_pyocd(
    window: Window,
    state: State<'_, SharedState>,
) -> Result<ArmToolchainStatus, String> {
    let root = default_managed_root();
    let w_prog = window.clone();
    let w_log = window.clone();
    let custom = state
        .lock()
        .ok()
        .and_then(|g| g.custom_arm_bin_dir.clone());
    let _ = tc_install_pyocd(
        &root,
        move |progress| {
            let _ = w_prog.emit("toolchain-progress", &progress);
        },
        move |line| {
            let _ = w_log.emit("flash-log", &line);
        },
    )
    .await
    .map_err(|e| e.to_string())?;
    Ok(tc_check_arm(&root, custom.as_deref()))
}

#[tauri::command]
fn delete_yosys_toolchain() -> Result<ToolchainStatus, String> {
    let root = default_managed_root();
    tc_delete_yosys(&root).map_err(|e| e.to_string())?;
    Ok(get_toolchain_status())
}

#[tauri::command]
fn delete_ghdl_toolchain() -> Result<Option<String>, String> {
    let root = default_managed_root();
    tc_delete_ghdl(&root).map_err(|e| e.to_string())?;
    Ok(check_ghdl_toolchain())
}

#[tauri::command]
fn delete_arm_toolchain(state: State<'_, SharedState>) -> Result<ArmToolchainStatus, String> {
    let root = default_managed_root();
    tc_delete_arm(&root).map_err(|e| e.to_string())?;
    let mut guard = state.lock().map_err(|e| e.to_string())?;
    guard.custom_arm_bin_dir = None;
    Ok(tc_check_arm(&root, None))
}

#[tauri::command]
fn delete_pyocd(
    window: Window,
    state: State<'_, SharedState>,
) -> Result<ArmToolchainStatus, String> {
    let root = default_managed_root();
    let custom = state
        .lock()
        .ok()
        .and_then(|g| g.custom_arm_bin_dir.clone());
    tc_delete_pyocd(&root, |line| {
        let _ = window.emit("flash-log", &line);
    })
    .map_err(|e| e.to_string())?;
    Ok(tc_check_arm(&root, custom.as_deref()))
}

#[tauri::command]
fn delete_pio_toolchain() -> Result<PioStatus, String> {
    let dir = isolated_pio_core_dir();
    if dir.exists() {
        std::fs::remove_dir_all(&dir).map_err(|e| e.to_string())?;
    }
    Ok(hw_check_pio())
}

#[tauri::command]
fn get_active_drc(state: State<'_, SharedState>) -> Result<Option<DrcReport>, String> {
    let guard = state.lock().map_err(|e| e.to_string())?;
    Ok(guard.active_drc.clone())
}

fn parse_target_mode(raw: Option<&str>) -> TargetMode {
    match raw.map(str::trim).map(str::to_ascii_lowercase).as_deref() {
        Some("real_fpga") | Some("realfpga") => TargetMode::RealFpga,
        _ => TargetMode::Esp32Hil,
    }
}

#[tauri::command]
fn validate_xdc(
    app: AppHandle,
    state: State<'_, SharedState>,
    xdc_text: String,
    top_module: Option<String>,
    target_mode: Option<String>,
    hdl_source: Option<String>,
    file_ext: Option<String>,
) -> Result<DrcReport, String> {
    let mode = parse_target_mode(target_mode.as_deref());
    let report = validate_xdc_with_mode(&xdc_text, mode).map_err(|e| e.to_string())?;
    {
        let mut guard = state.lock().map_err(|e| e.to_string())?;
        guard.active_drc = Some(report.clone());
        if let Some(top) = top_module {
            guard.active_top_module = top;
        } else if guard.active_top_module.is_empty() {
            guard.active_top_module = "z720_blinky".to_string();
        }
        if let Some(hdl) = hdl_source {
            guard.active_hdl_source = hdl;
        }
        if let Some(ext) = file_ext {
            guard.active_file_ext = ext;
        }
        sync_mock_context(&guard, false);
    }
    let _ = app.emit("drc-updated", &report);
    Ok(report)
}

#[tauri::command]
fn run_synthesis_and_sta(
    app: AppHandle,
    state: State<'_, SharedState>,
    hdl_source: String,
    file_ext: String,
    top_module: String,
    xdc_text: String,
) -> Result<StaReport, String> {
    let drc = openfpga_xdc::validate_xdc(&xdc_text).map_err(|e| e.to_string())?;
    {
        let mut guard = state.lock().map_err(|e| e.to_string())?;
        guard.active_drc = Some(drc.clone());
        guard.active_top_module = top_module.clone();
        guard.active_hdl_source = hdl_source.clone();
        guard.active_file_ext = file_ext.clone();
        sync_mock_context(&guard, false);
    }
    let _ = app.emit("drc-updated", &drc);

    let yosys_path = resolve_yosys_path(&default_managed_root())
        .ok_or_else(|| "Yosys not found. Install or import oss-cad-suite first.".to_string())?;

    let work_dir = std::env::temp_dir().join("openfpga_esp_synth");
    std::fs::create_dir_all(&work_dir).map_err(|e| e.to_string())?;

    let clean_ext = file_ext.trim_start_matches('.');
    let hdl_path = work_dir.join(format!("{top_module}.{clean_ext}"));
    let json_path = work_dir.join(format!("{top_module}.json"));
    std::fs::write(&hdl_path, &hdl_source).map_err(|e| e.to_string())?;

    let runner = YosysRunner::new(YosysConfig {
        yosys_path: Some(yosys_path.clone()),
        ghdl_path: resolve_ghdl_path(&default_managed_root()),
        extra_args: Vec::new(),
    });
    let out = runner
        .synthesize(&[hdl_path], &top_module, &json_path)
        .map_err(|e| e.to_string())?;

    let raw_json = std::fs::read_to_string(&out.json_path).map_err(|e| e.to_string())?;
    let netlist = parse_yosys_json(&raw_json).map_err(|e| e.to_string())?;
    let (_, module) = select_module(&netlist, Some(&top_module)).map_err(|e| e.to_string())?;

    let sta = if drc.clocks.is_empty() {
        run_sta(module, 10.0).map_err(|e| e.to_string())?
    } else {
        run_sta_with_xdc(module, &drc).map_err(|e| e.to_string())?
    };

    let mut guard = state.lock().map_err(|e| e.to_string())?;
    guard.active_sta = Some(sta.clone());
    Ok(sta)
}

#[tauri::command]
fn scan_serial_ports() -> Result<Vec<DetectedSerialPort>, String> {
    scan_serial_ports_windows()
}

#[tauri::command]
fn list_serial_ports() -> Vec<EspPortInfo> {
    list_esp32_s3_ports()
}

#[tauri::command]
fn get_mock_mode(state: State<'_, SharedState>) -> Result<bool, String> {
    let guard = state.lock().map_err(|e| e.to_string())?;
    Ok(guard.mock_mode)
}

#[tauri::command]
fn set_mock_mode(app: AppHandle, state: State<'_, SharedState>, mock_mode: bool) -> Result<(), String> {
    {
        let mut guard = state.lock().map_err(|e| e.to_string())?;
        guard.mock_mode = mock_mode;
    }
    let _ = app.emit("hil-mode-changed", mock_mode);
    Ok(())
}

#[tauri::command]
fn get_target_mode(state: State<'_, SharedState>) -> Result<String, String> {
    let guard = state.lock().map_err(|e| e.to_string())?;
    if guard.target_mode.is_empty() {
        Ok("esp32_hil".to_string())
    } else {
        Ok(guard.target_mode.clone())
    }
}

#[tauri::command]
fn set_target_mode(app: AppHandle, state: State<'_, SharedState>, target_mode: String) -> Result<(), String> {
    {
        let mut guard = state.lock().map_err(|e| e.to_string())?;
        guard.target_mode = target_mode.clone();
    }
    let _ = app.emit("target-mode-changed", target_mode);
    Ok(())
}

#[tauri::command]
fn sync_mock_hdl(
    state: State<'_, SharedState>,
    hdl_source: String,
    file_ext: String,
    top_module: Option<String>,
) -> Result<(), String> {
    let mut guard = state.lock().map_err(|e| e.to_string())?;
    guard.active_hdl_source = hdl_source;
    guard.active_file_ext = file_ext;
    if let Some(top) = top_module {
        if !top.trim().is_empty() {
            guard.active_top_module = top;
        }
    }
    sync_mock_context(&guard, false);
    Ok(())
}

#[tauri::command]
fn set_virtual_override(
    app: AppHandle,
    state: State<'_, SharedState>,
    bit_mask: u16,
    enabled: bool,
) -> Result<u16, String> {
    let next = {
        let mut guard = state.lock().map_err(|e| e.to_string())?;
        if enabled {
            guard.virtual_override_mask |= bit_mask;
        } else {
            guard.virtual_override_mask = openfpga_hw::release_override_bits(
                guard.virtual_override_mask,
                bit_mask,
            );
        }
        guard.virtual_override_mask
    };
    let _ = app.emit("virtual-override-changed", next);
    Ok(next)
}

#[tauri::command]
fn release_virtual_override(
    app: AppHandle,
    state: State<'_, SharedState>,
    release_mask: Option<u16>,
) -> Result<u16, String> {
    let next = {
        let mut guard = state.lock().map_err(|e| e.to_string())?;
        guard.virtual_override_mask = match release_mask {
            Some(mask) => openfpga_hw::release_override_bits(guard.virtual_override_mask, mask),
            None => openfpga_hw::release_all_overrides(),
        };
        guard.virtual_override_mask
    };
    let _ = app.emit("virtual-override-changed", next);
    Ok(next)
}

fn frdm_ila_arm_command(
    drc: Option<&openfpga_xdc::DrcReport>,
    config: &IlaConfig,
    immediate: bool,
) -> String {
    let mode = if immediate || config.capture_mode == openfpga_wave::IlaCaptureMode::Immediate {
        "IMMEDIATE"
    } else {
        "TRIGGER"
    };
    let probe_bit = drc
        .and_then(|d| {
            d.bindings
                .iter()
                .position(|b| b.port_name == config.trigger_signal)
        })
        .unwrap_or(0);
    let op = match config.condition {
        openfpga_wave::IlaTriggerCondition::FallingEdge => "FALLING",
        openfpga_wave::IlaTriggerCondition::Equals(0) => "EQ0",
        openfpga_wave::IlaTriggerCondition::Equals(_) => "EQ1",
        _ => "RISING",
    };
    let depth = config.clamped_depth();
    let pre = config.clamped_trigger_index();
    format!("ILA_ARM:{mode}:{probe_bit}:{op}:{depth}:{pre}\n")
}

fn build_frdm_waveform_data(
    samples: &[u32],
    drc: Option<&openfpga_xdc::DrcReport>,
    config: Option<&IlaConfig>,
) -> WaveformData {
    let mut signals = Vec::new();
    if let Some(drc_rep) = drc {
        for (bit_idx, binding) in drc_rep.bindings.iter().enumerate().take(32) {
            let mut transitions = Vec::new();
            let mut prev: Option<char> = None;
            for (t, &word) in samples.iter().enumerate() {
                let ch = if ((word >> bit_idx) & 1) != 0 { '1' } else { '0' };
                if prev != Some(ch) {
                    transitions.push((t as u64, ch.to_string()));
                    prev = Some(ch);
                }
            }
            if transitions.is_empty() {
                transitions.push((0, "0".to_string()));
            }
            signals.push(openfpga_wave::WaveSignal {
                id: format!("hw_{bit_idx}"),
                name: binding.port_name.clone(),
                width: 1,
                radix: openfpga_wave::WaveRadix::Bin,
                transitions,
            });
        }
    } else if let Some(cfg) = config {
        for (idx, name) in cfg.probe_signals.iter().enumerate() {
            signals.push(openfpga_wave::WaveSignal {
                id: format!("hw_{idx}"),
                name: name.clone(),
                width: 1,
                radix: openfpga_wave::WaveRadix::Bin,
                transitions: vec![(0, "0".to_string())],
            });
        }
    }
    WaveformData {
        timescale: "1ns".to_string(),
        end_time: samples.len().saturating_sub(1) as u64,
        signals,
    }
}

#[tauri::command]
fn connect_hil(
    app: AppHandle,
    state: State<'_, SharedState>,
    port_name: Option<String>,
    mock_mode: bool,
    hdl_source: Option<String>,
    file_ext: Option<String>,
    esp_model: Option<String>,
) -> Result<(), String> {
    disconnect_internal(&state)?;

    let mock_ctx = {
        let mut guard = state.lock().map_err(|e| e.to_string())?;
        guard.mock_mode = mock_mode;
        if let Some(hdl) = hdl_source {
            guard.active_hdl_source = hdl;
        }
        if let Some(ext) = file_ext {
            guard.active_file_ext = ext;
        }
        sync_mock_context(&guard, false);
        Arc::clone(&guard.mock_context)
    };
    let _ = app.emit("hil-mode-changed", mock_mode);

    let model = EspModel::from_id(esp_model.as_deref());
    let (session, task) = if mock_mode {
        let session = HilSession::start(MockHilDeviceStream::new(mock_ctx));
        let mut rx = session.subscribe_telemetry();
        let shared_for_task = Arc::clone(&state);
        let app_clone = app.clone();
        let task = tauri::async_runtime::spawn(async move {
            while rx.changed().await.is_ok() {
                let maybe_frame = *rx.borrow_and_update();
                if let Some(frame) = maybe_frame {
                    let triggered_wf = {
                        if let Ok(mut guard) = shared_for_task.lock() {
                            if guard.ila_buffer.push_sample(&frame) {
                                guard.ila_buffer.take_waveform()
                            } else {
                                None
                            }
                        } else {
                            None
                        }
                    };
                    if let Some(wf) = triggered_wf {
                        let _ = app_clone.emit("ila-triggered", &wf);
                    }
                    if app_clone.emit("hil-telemetry", &frame).is_err() {
                        break;
                    }
                }
            }
        });
        (session, task)
    } else if model.is_frdm_mcxa156() {
        let port = port_name
            .filter(|s| !s.trim().is_empty())
            .ok_or_else(|| "Select a COM port or enable Mock HIL mode.".to_string())?;
        let (session, mut ascii_rx) =
            HilSession::connect_serial_ascii(&port, 115_200).map_err(|e| e.to_string())?;
        let shared_for_task = Arc::clone(&state);
        let app_clone = app.clone();
        let task = tauri::async_runtime::spawn(async move {
            let mut seq: u16 = 0;
            let mut sim_cycles: u64 = 0;
            let mut last_out_mask: u16 = 0;
            let mut last_phys_mask: u16 = 0;
            let mut frdm_samples: Vec<u32> = Vec::with_capacity(openfpga_wave::MAX_ILA_SAMPLES);
            while let Some(ev) = ascii_rx.recv().await {
                match ev {
                    AsciiHilEvent::OutMask(mask) => {
                        last_out_mask = mask;
                        seq = seq.wrapping_add(1);
                        sim_cycles = sim_cycles.wrapping_add(1);
                        let frame = openfpga_hw::DeviceTelemetryFrame {
                            seq,
                            outputs_mask: last_out_mask,
                            physical_inputs_mask: last_phys_mask,
                            sim_cycles,
                            status_flags: 1,
                        };
                        if app_clone.emit("hil-telemetry", &frame).is_err() {
                            break;
                        }
                    }
                    AsciiHilEvent::InPhysMask(phys) => {
                        last_phys_mask = phys;
                        seq = seq.wrapping_add(1);
                        let frame = openfpga_hw::DeviceTelemetryFrame {
                            seq,
                            outputs_mask: last_out_mask,
                            physical_inputs_mask: last_phys_mask,
                            sim_cycles,
                            status_flags: 1,
                        };
                        if app_clone.emit("hil-telemetry", &frame).is_err() {
                            break;
                        }
                    }
                    AsciiHilEvent::IlaSample { idx, probe_word } => {
                        if idx == 0 {
                            frdm_samples.clear();
                        }
                        if frdm_samples.len() < openfpga_wave::MAX_ILA_SAMPLES {
                            frdm_samples.push(probe_word);
                        }
                        let _ = app_clone.emit(
                            "ila-progress",
                            serde_json::json!({ "received": frdm_samples.len() }),
                        );
                    }
                    AsciiHilEvent::IlaDone { trigger_idx } => {
                        let wf = {
                            if let Ok(guard) = shared_for_task.lock() {
                                build_frdm_waveform_data(
                                    &frdm_samples,
                                    guard.active_drc.as_ref(),
                                    None,
                                )
                            } else {
                                build_frdm_waveform_data(&frdm_samples, None, None)
                            }
                        };
                        let _ = app_clone.emit("ila-trigger-idx", trigger_idx);
                        let _ = app_clone.emit("ila-triggered", &wf);
                    }
                    AsciiHilEvent::LoadbAck { ok, detail } => {
                        let _ = app_clone.emit(
                            "hil-loadb-ack",
                            serde_json::json!({ "ok": ok, "detail": detail }),
                        );
                    }
                    AsciiHilEvent::RegResponse(line) => {
                        let _ = app_clone.emit("hil-reg-response", &line);
                    }
                }
            }
        });
        (session, task)
    } else {
        let port = port_name
            .filter(|s| !s.trim().is_empty())
            .ok_or_else(|| "Select a COM port or enable Mock HIL mode.".to_string())?;
        let session = HilSession::connect_serial(&port, 115_200).map_err(|e| e.to_string())?;
        let mut rx = session.subscribe_telemetry();
        let shared_for_task = Arc::clone(&state);
        let app_clone = app.clone();
        let task = tauri::async_runtime::spawn(async move {
            while rx.changed().await.is_ok() {
                let maybe_frame = *rx.borrow_and_update();
                if let Some(frame) = maybe_frame {
                    let triggered_wf = {
                        if let Ok(mut guard) = shared_for_task.lock() {
                            if guard.ila_buffer.push_sample(&frame) {
                                guard.ila_buffer.take_waveform()
                            } else {
                                None
                            }
                        } else {
                            None
                        }
                    };
                    if let Some(wf) = triggered_wf {
                        let _ = app_clone.emit("ila-triggered", &wf);
                    }
                    if app_clone.emit("hil-telemetry", &frame).is_err() {
                        break;
                    }
                }
            }
        });
        (session, task)
    };

    let mut guard = state.lock().map_err(|e| e.to_string())?;
    guard.hil_session = Some(session);
    guard.telemetry_task = Some(task);
    Ok(())
}

#[tauri::command]
fn disconnect_hil(state: State<'_, SharedState>) -> Result<(), String> {
    disconnect_internal(&state)
}

fn disconnect_internal(state: &State<'_, SharedState>) -> Result<(), String> {
    let mut guard = state.lock().map_err(|e| e.to_string())?;
    if let Some(task) = guard.telemetry_task.take() {
        task.abort();
    }
    if let Some(session) = guard.hil_session.take() {
        session.shutdown();
    }
    Ok(())
}

#[tauri::command]
fn update_virtual_inputs(
    app: AppHandle,
    state: State<'_, SharedState>,
    virtual_inputs_mask: u16,
    clock_control: u8,
    target_hz: u32,
) -> Result<(), String> {
    let mut guard = state.lock().map_err(|e| e.to_string())?;
    let arbitrated_mask = if guard.target_mode == "virtual_board"
        || guard.mock_mode
        || guard
            .hil_session
            .as_ref()
            .is_some_and(|s| s.is_ascii_mode())
    {
        virtual_inputs_mask
    } else {
        match &guard.active_drc {
            Some(drc) => apply_input_arbitration(drc, virtual_inputs_mask),
            None => virtual_inputs_mask,
        }
    };
    let ctrl = ClockControl::try_from(clock_control).map_err(|e| e.to_string())?;
    guard.input_seq = guard.input_seq.wrapping_add(1);
    let seq = guard.input_seq;

    if let Some(session) = &guard.hil_session {
        session.set_host_input(HostInputFrame {
            seq,
            virtual_inputs_mask: arbitrated_mask,
            clock_control: ctrl,
            target_hz,
        });
    }
    let _ = app.emit("virtual-inputs-changed", arbitrated_mask);
    Ok(())
}

#[tauri::command]
fn generate_rtl_schematic(
    hdl_source: String,
    file_ext: String,
    top_module: String,
) -> Result<RtlGraph, String> {
    let yosys_path = resolve_yosys_path(&default_managed_root())
        .ok_or_else(|| "Yosys not found. Install or import oss-cad-suite first.".to_string())?;

    let work_dir = std::env::temp_dir().join("openfpga_esp_elaborate");
    std::fs::create_dir_all(&work_dir).map_err(|e| e.to_string())?;

    let clean_ext = file_ext.trim_start_matches('.');
    let hdl_path = work_dir.join(format!("{top_module}.{clean_ext}"));
    let json_path = work_dir.join(format!("{top_module}_rtl.json"));
    std::fs::write(&hdl_path, &hdl_source).map_err(|e| e.to_string())?;

    let runner = YosysRunner::new(YosysConfig {
        yosys_path: Some(yosys_path.clone()),
        ghdl_path: resolve_ghdl_path(&default_managed_root()),
        extra_args: Vec::new(),
    });
    let out = runner
        .elaborate_rtl(&hdl_path, &top_module, &json_path)
        .map_err(|e| e.to_string())?;

    let raw_json = std::fs::read_to_string(&out.json_path).map_err(|e| e.to_string())?;
    let graph = parse_rtl_json(&raw_json, Some(&top_module)).map_err(|e| e.to_string())?;
    Ok(graph)
}

#[tauri::command]
fn run_hdl_testbench(
    hdl_source: String,
    tb_source: String,
    file_ext: String,
    top_tb: String,
) -> Result<SimulationResult, String> {
    let yosys_path = resolve_yosys_path(&default_managed_root())
        .ok_or_else(|| "oss-cad-suite not found. Install or import toolchain first.".to_string())?;
    let oss_root = yosys_path
        .parent()
        .and_then(|bin| bin.parent())
        .ok_or_else(|| "Could not resolve oss-cad-suite root directory.".to_string())?;

    let mut extra_dirs = Vec::new();
    if let Some(ghdl_exe) = resolve_ghdl_path(&default_managed_root()) {
        if let Some(dir) = ghdl_exe.parent() {
            extra_dirs.push(dir.to_path_buf());
        }
    }

    run_testbench_with_tools(
        oss_root,
        &extra_dirs,
        &hdl_source,
        &tb_source,
        &file_ext,
        &top_tb,
    )
    .map_err(|e| e.to_string())
}

#[tauri::command]
fn arm_ila_trigger(state: State<'_, SharedState>, config: IlaConfig) -> Result<(), String> {
    let mut guard = state.lock().map_err(|e| e.to_string())?;
    if let Some(session) = &guard.hil_session {
        if session.is_ascii_mode() {
            let cmd = frdm_ila_arm_command(guard.active_drc.as_ref(), &config, false);
            session.send_ascii_command(cmd);
        }
    }
    guard.ila_buffer.arm(config);
    Ok(())
}

#[tauri::command]
fn stop_ila_capture(state: State<'_, SharedState>) -> Result<(), String> {
    let guard = state.lock().map_err(|e| e.to_string())?;
    if let Some(session) = &guard.hil_session {
        if session.is_ascii_mode() {
            session.send_ascii_command("ILA_STOP\n".to_string());
        }
    }
    let _ = guard.ila_buffer.take_waveform();
    Ok(())
}

#[tauri::command]
fn get_ila_capture(state: State<'_, SharedState>) -> Result<Option<WaveformData>, String> {
    let guard = state.lock().map_err(|e| e.to_string())?;
    Ok(guard.ila_buffer.take_waveform())
}

#[tauri::command]
fn simulate_forced_stimulus(
    config: SimulationConfig,
    hdl_source: Option<String>,
    file_ext: Option<String>,
) -> Result<WaveformData, String> {
    let mut wf = generate_forced_stimulus_vcd(&config);
    if let Some(hdl) = hdl_source {
        if !hdl.trim().is_empty() {
            let ext = file_ext.as_deref().unwrap_or("sv");
            evaluate_hdl_outputs_for_forces(&mut wf, &hdl, ext);
        }
    }
    Ok(wf)
}

#[tauri::command]
fn run_immediate_ila_capture(
    state: State<'_, SharedState>,
    config: IlaConfig,
    sim_config: Option<SimulationConfig>,
    hdl_source: Option<String>,
    file_ext: Option<String>,
) -> Result<WaveformData, String> {
    if let Some(sc) = sim_config {
        if !sc.forces.is_empty() {
            let mut wf = generate_forced_stimulus_vcd(&sc);
            if let Some(hdl) = hdl_source {
                if !hdl.trim().is_empty() {
                    let ext = file_ext.as_deref().unwrap_or("sv");
                    evaluate_hdl_outputs_for_forces(&mut wf, &hdl, ext);
                }
            }
            return Ok(wf);
        }
    }

    let mut guard = state.lock().map_err(|e| e.to_string())?;
    if let Some(session) = &guard.hil_session {
        if session.is_ascii_mode() {
            let cmd = frdm_ila_arm_command(guard.active_drc.as_ref(), &config, true);
            session.send_ascii_command(cmd);
        }
    }
    if let Some(existing) = guard.ila_buffer.take_waveform() {
        return Ok(existing);
    }

    // Synthesize an immediate snapshot of the requested probes if no live frames are buffered yet
    let depth = config.sample_depth.clamp(1, openfpga_wave::MAX_ILA_SAMPLES) as u64;
    let signals = config
        .probe_signals
        .iter()
        .enumerate()
        .map(|(idx, name)| {
            let is_bus = name.contains('[');
            openfpga_wave::WaveSignal {
                id: format!("imm_{idx}"),
                name: name.clone(),
                width: if name.contains("3:0") {
                    4
                } else if name.contains("1:0") {
                    2
                } else if name == "outputs_mask" {
                    16
                } else {
                    1
                },
                radix: if is_bus {
                    openfpga_wave::WaveRadix::Hex
                } else {
                    openfpga_wave::WaveRadix::Bin
                },
                transitions: vec![(0, if is_bus { "0000".into() } else { "0".into() })],
            }
        })
        .collect();

    guard.ila_buffer.arm(config);
    Ok(WaveformData {
        timescale: "1ns".to_string(),
        end_time: depth.saturating_sub(1),
        signals,
    })
}

fn decode_base64_bytes(input: &str) -> Result<Vec<u8>, String> {
    let mut out = Vec::with_capacity((input.len() * 3) / 4);
    let mut buf: u32 = 0;
    let mut bits: u8 = 0;
    for b in input.bytes() {
        if b.is_ascii_whitespace() {
            continue;
        }
        if b == b'=' {
            break;
        }
        let val = match b {
            b'A'..=b'Z' => b - b'A',
            b'a'..=b'z' => b - b'a' + 26,
            b'0'..=b'9' => b - b'0' + 52,
            b'+' => 62,
            b'/' => 63,
            _ => return Err("Invalid base64 character in PNG payload".to_string()),
        };
        buf = (buf << 6) | (val as u32);
        bits += 6;
        if bits >= 8 {
            bits -= 8;
            out.push(((buf >> bits) & 0xFF) as u8);
        }
    }
    Ok(out)
}

#[tauri::command]
fn save_waveform_png(
    project_dir: Option<String>,
    filename: String,
    png_base64: String,
) -> Result<String, String> {
    let raw_b64 = png_base64
        .split_once(',')
        .map(|(_, b)| b)
        .unwrap_or(&png_base64);
    let bytes = decode_base64_bytes(raw_b64)?;
    let safe_name = std::path::Path::new(&filename)
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or("openfpga_waveform.png");
    let out_dir = match project_dir.as_deref().map(str::trim) {
        Some(dir) if !dir.is_empty() => std::path::PathBuf::from(dir).join("exports"),
        _ => std::env::var_os("USERPROFILE")
            .map(|h| std::path::PathBuf::from(h).join("Downloads"))
            .unwrap_or_else(std::env::temp_dir),
    };
    std::fs::create_dir_all(&out_dir).map_err(|e| e.to_string())?;
    let out_path = out_dir.join(safe_name);
    std::fs::write(&out_path, &bytes).map_err(|e| e.to_string())?;
    Ok(out_path.display().to_string())
}

#[tauri::command]
fn save_waveform_vcd(
    project_dir: Option<String>,
    filename: String,
    vcd_text: String,
) -> Result<String, String> {
    let safe_name = std::path::Path::new(&filename)
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or("openfpga_hla_capture.vcd");
    let out_dir = match project_dir.as_deref().map(str::trim) {
        Some(dir) if !dir.is_empty() => std::path::PathBuf::from(dir).join("exports"),
        _ => std::env::var_os("USERPROFILE")
            .map(|h| std::path::PathBuf::from(h).join("Downloads"))
            .unwrap_or_else(std::env::temp_dir),
    };
    std::fs::create_dir_all(&out_dir).map_err(|e| e.to_string())?;
    let out_path = out_dir.join(safe_name);
    std::fs::write(&out_path, vcd_text.as_bytes()).map_err(|e| e.to_string())?;
    Ok(out_path.display().to_string())
}

#[tauri::command]
fn create_project(
    app: AppHandle,
    state: State<'_, SharedState>,
    project_dir: String,
    project_name: String,
    default_lang: String,
) -> Result<ProjectState, String> {
    let proj = create_project_on_disk(&project_dir, &project_name, &default_lang)?;
    {
        let mut guard = state.lock().map_err(|e| e.to_string())?;
        guard.active_drc = None;
        guard.active_sta = None;
        guard.active_top_module = proj.manifest.top_module.clone();
        guard.host_accel.reset_timeline();
        sync_mock_context(&guard, true);
    }
    let _ = app.emit("project-changed", &proj.manifest);
    emit_zero_telemetry(&app);
    Ok(proj)
}

#[tauri::command]
fn open_project(
    app: AppHandle,
    state: State<'_, SharedState>,
    project_dir: String,
) -> Result<ProjectState, String> {
    let proj = open_project_from_disk(&project_dir)?;
    {
        let mut guard = state.lock().map_err(|e| e.to_string())?;
        guard.active_drc = None;
        guard.active_sta = None;
        guard.active_top_module = proj.manifest.top_module.clone();
        guard.host_accel.reset_timeline();
        sync_mock_context(&guard, true);
    }
    let _ = app.emit("project-changed", &proj.manifest);
    emit_zero_telemetry(&app);
    Ok(proj)
}

#[tauri::command]
fn add_project_file(
    project_dir: String,
    category: String,
    rel_path: String,
    content: String,
) -> Result<ProjectState, String> {
    add_project_file_on_disk(&project_dir, &category, &rel_path, &content)
}

#[tauri::command]
fn save_project_file(
    project_dir: String,
    rel_path: String,
    content: String,
) -> Result<(), String> {
    save_project_file_on_disk(&project_dir, &rel_path, &content)
}

#[tauri::command]
fn set_top_module(
    state: State<'_, SharedState>,
    project_dir: String,
    top_module: String,
    is_sim: bool,
) -> Result<ProjectManifest, String> {
    let manifest = set_top_module_on_disk(&project_dir, &top_module, is_sim)?;
    if !is_sim {
        let mut guard = state.lock().map_err(|e| e.to_string())?;
        guard.active_top_module = manifest.top_module.clone();
        sync_mock_context(&guard, false);
    }
    Ok(manifest)
}

#[tauri::command]
fn build_and_flash_esp32(
    app: AppHandle,
    state: State<'_, SharedState>,
    hdl_source: String,
    xdc_source: String,
    file_ext: String,
    top_module: String,
    com_port: String,
    project_dir: Option<String>,
    esp_model: Option<String>,
) -> Result<String, String> {
    let model = EspModel::from_id(esp_model.as_deref());
    disconnect_internal(&state)?;
    let trimmed_port = com_port.trim();
    if !model.is_frdm_mcxa156() {
        if trimmed_port.is_empty() {
            return Err("No COM port selected. Connect an ESP32-S3 over USB first.".to_string());
        }
        let detected = scan_serial_ports_windows()?;
        if !detected
            .iter()
            .any(|p| p.port_name.eq_ignore_ascii_case(trimmed_port) && p.is_esp32)
        {
            return Err(format!(
                "No ESP32 device detected on `{trimmed_port}`. Connect an ESP32-S3 over USB and refresh COM ports."
            ));
        }
    }

    let drc = openfpga_xdc::validate_xdc(&xdc_source).map_err(|e| e.to_string())?;
    if !drc.errors.is_empty() {
        return Err(format!(
            "XDC validation failed with {} DRC error(s). Fix DRC errors before flashing.",
            drc.errors.len()
        ));
    }
    {
        let mut guard = state.lock().map_err(|e| e.to_string())?;
        guard.active_drc = Some(drc.clone());
        guard.active_top_module = top_module.clone();
        guard.active_hdl_source = hdl_source.clone();
        guard.active_file_ext = file_ext.clone();
        sync_mock_context(&guard, false);
    }
    let _ = app.emit("drc-updated", &drc);

    let yosys_path = resolve_yosys_path(&default_managed_root())
        .ok_or_else(|| "Yosys not found. Install or import oss-cad-suite first.".to_string())?;

    let build_dir = match project_dir {
        Some(dir) if !dir.trim().is_empty() => std::path::PathBuf::from(dir).join("build"),
        _ => std::env::temp_dir().join("openfpga_esp_build"),
    };
    std::fs::create_dir_all(&build_dir).map_err(|e| e.to_string())?;

    let clean_ext = file_ext.trim_start_matches('.');
    let hdl_path = build_dir.join(format!("{top_module}.{clean_ext}"));
    let cxxrtl_path = build_dir.join("design_cxxrtl.cpp");
    let pin_map_path = build_dir.join("pin_map.h");
    std::fs::write(&hdl_path, &hdl_source).map_err(|e| e.to_string())?;

    let _ = app.emit(
        "flash-log",
        format!("[CXXRTL] Generating C++ model for `{top_module}`..."),
    );
    let runner = YosysRunner::new(YosysConfig {
        yosys_path: Some(yosys_path.clone()),
        ghdl_path: resolve_ghdl_path(&default_managed_root()),
        extra_args: Vec::new(),
    });
    runner
        .generate_cxxrtl(&hdl_path, &top_module, &cxxrtl_path)
        .map_err(|e| e.to_string())?;

    let pin_header = generate_pin_map_header(&drc, &top_module);
    std::fs::write(&pin_map_path, &pin_header).map_err(|e| e.to_string())?;
    for (probe_idx, b) in drc.bindings.iter().enumerate() {
        let bit_str = b
            .bit_index
            .map(|v| v.to_string())
            .unwrap_or_else(|| "clk".to_string());
        let _ = app.emit(
            "flash-log",
            format!(
                "[PIN MAP] probe_bit={probe_idx} port={} pin={} dir={:?} canon_bit={bit_str}",
                b.port_name, b.package_pin, b.direction
            ),
        );
    }
    let _ = app.emit(
        "flash-log",
        format!(
            "[CXXRTL] Saved design_cxxrtl.cpp and pin_map.h to {}",
            build_dir.display()
        ),
    );

    if model.is_frdm_mcxa156() {
        let frdm_candidates = [
            std::path::PathBuf::from("firmware/targets/frdm_mcxa156"),
            std::path::PathBuf::from("../firmware/targets/frdm_mcxa156"),
            std::path::PathBuf::from("../../firmware/targets/frdm_mcxa156"),
        ];
        let frdm_dir = frdm_candidates
            .into_iter()
            .find(|p| p.join("src").join("main.cpp").is_file())
            .unwrap_or_else(|| build_dir.clone());
        let inc_dir = frdm_dir.join("include");
        let _ = std::fs::create_dir_all(&inc_dir);
        let _ = std::fs::copy(&cxxrtl_path, inc_dir.join("design_cxxrtl.cpp"));
        let _ = std::fs::copy(&pin_map_path, inc_dir.join("pin_map.h"));
        let _ = app.emit(
            "flash-log",
            "[MCXA156] Staged design_cxxrtl.cpp & pin_map.h for NXP FRDM-MCXA156 (arm-none-eabi-g++ + MCU-Link, bypassing platformio.ini)",
        );
        let custom_arm = state
            .lock()
            .ok()
            .and_then(|g| g.custom_arm_bin_dir.clone());
        let arm_status = tc_check_arm(&default_managed_root(), custom_arm.as_deref());
        let arm_gpp = arm_status.arm_gcc_path.map(std::path::PathBuf::from);
        let pyocd_exe = arm_status.pyocd_path.map(std::path::PathBuf::from);
        let cxxrtl_inc = yosys_path
            .parent()
            .and_then(|bin| bin.parent())
            .map(|root| root.join("share").join("yosys").join("include").join("backends").join("cxxrtl").join("runtime"));
        run_frdm_mcxa156_flash_with_paths(
            &frdm_dir,
            &build_dir,
            arm_gpp.as_deref(),
            pyocd_exe.as_deref(),
            cxxrtl_inc.as_deref(),
            |line| {
                let _ = app.emit("flash-log", &line);
            },
        )
        .map_err(|e| e.to_string())?;

        return Ok(format!(
            "Flashed NXP FRDM-MCXA156 (`{top_module}`) via MCU-Link{}",
            if trimmed_port.is_empty() {
                String::new()
            } else {
                format!(" ({trimmed_port})")
            }
        ));
    }

    // Stage into firmware/esp32s3_hil/include if template is present
    let fw_candidates = [
        std::path::PathBuf::from("firmware/esp32s3_hil"),
        std::path::PathBuf::from("../firmware/esp32s3_hil"),
        std::path::PathBuf::from("../../firmware/esp32s3_hil"),
    ];
    let fw_dir = fw_candidates
        .into_iter()
        .find(|p| p.join("platformio.ini").is_file())
        .unwrap_or_else(|| build_dir.clone());

    if fw_dir.join("platformio.ini").is_file() {
        let inc_dir = fw_dir.join("include");
        let _ = std::fs::create_dir_all(&inc_dir);
        let _ = std::fs::copy(&cxxrtl_path, inc_dir.join("design_cxxrtl.cpp"));
        let _ = std::fs::copy(&pin_map_path, inc_dir.join("pin_map.h"));
        std::fs::write(fw_dir.join("platformio.ini"), model.render_platformio_ini())
            .map_err(|e| e.to_string())?;
        let _ = app.emit(
            "flash-log",
            format!("[PIO] Configured platformio.ini for board `{}`", model.pio_board()),
        );
    }

    run_esp32_flash(&fw_dir, &build_dir, &com_port, |line| {
        let _ = app.emit("flash-log", &line);
    })
    .map_err(|e| e.to_string())?;

    Ok(format!(
        "Successfully built and flashed `{top_module}` ({}) on {com_port}.",
        model.pio_board()
    ))
}

#[tauri::command]
fn detect_real_fpgas() -> Result<FpgaDetectResult, String> {
    let yosys_path = resolve_yosys_path(&default_managed_root())
        .ok_or_else(|| "oss-cad-suite not found. Install or import toolchain first.".to_string())?;
    let oss_root = yosys_path
        .parent()
        .and_then(|bin| bin.parent())
        .ok_or_else(|| "Could not resolve oss-cad-suite root directory.".to_string())?;

    detect_jtag_devices(oss_root).map_err(|e| e.to_string())
}

#[tauri::command]
fn program_real_fpga(
    app: AppHandle,
    bitstream_path: String,
    board: Option<String>,
    cable: Option<String>,
    write_flash: bool,
) -> Result<String, String> {
    let yosys_path = resolve_yosys_path(&default_managed_root())
        .ok_or_else(|| "oss-cad-suite not found. Install or import toolchain first.".to_string())?;
    let oss_root = yosys_path
        .parent()
        .and_then(|bin| bin.parent())
        .ok_or_else(|| "Could not resolve oss-cad-suite root directory.".to_string())?;

    let _ = app.emit(
        "flash-log",
        format!("[JTAG] Programming FPGA with `{bitstream_path}`..."),
    );

    let log = program_fpga_bitstream(
        oss_root,
        std::path::Path::new(&bitstream_path),
        board.as_deref(),
        cable.as_deref(),
        write_flash,
    )
    .map_err(|e| e.to_string())?;

    for line in log.lines().filter(|l| !l.trim().is_empty()) {
        let _ = app.emit("flash-log", line);
    }

    Ok(log)
}

#[tauri::command]
fn import_custom_xdc(project_dir: String, source_path: String) -> Result<ProjectState, String> {
    let src = std::path::PathBuf::from(source_path.trim());
    if !src.is_file() {
        return Err(format!("XDC file not found at `{}`", src.display()));
    }
    let file_name = src
        .file_name()
        .and_then(|n| n.to_str())
        .ok_or_else(|| "Invalid XDC filename".to_string())?;
    let content = std::fs::read_to_string(&src).map_err(|e| e.to_string())?;
    add_project_file_on_disk(&project_dir, "xdc", file_name, &content)
}

#[tauri::command]
fn check_pio_toolchain() -> Result<PioStatus, String> {
    Ok(hw_check_pio())
}

#[tauri::command]
fn install_pio_toolchain(app: AppHandle) -> Result<PioStatus, String> {
    hw_install_pio(|line| {
        let _ = app.emit("flash-log", &line);
    })
    .map_err(|e| e.to_string())
}

#[tauri::command]
async fn install_python_and_pio(
    app: AppHandle,
    python_version: String,
    clean_reinstall: Option<bool>,
) -> Result<PioStatus, String> {
    let ver = python_version.trim().to_string();
    if ver.is_empty()
        || !ver
            .chars()
            .all(|c| c.is_ascii_digit() || c == '.')
    {
        return Err(format!("Invalid Python version `{ver}` (expected e.g. 3.12.8)."));
    }

    let managed_root = default_managed_root();
    let target_dir = managed_root.join(format!("python-{ver}"));
    let iso_pio = isolated_pio_core_dir();

    if clean_reinstall.unwrap_or(false) {
        let _ = app.emit(
            "flash-log",
            format!(
                "[PYTHON+PIO] Clean reinstall: removing {} and {}",
                target_dir.display(),
                iso_pio.display()
            ),
        );
        if target_dir.exists() {
            let _ = tokio::fs::remove_dir_all(&target_dir).await;
        }
        if iso_pio.exists() {
            let _ = tokio::fs::remove_dir_all(&iso_pio).await;
        }
    }

    let _ = tokio::fs::create_dir_all(&iso_pio).await;
    let python_exe_target = target_dir.join("python.exe");

    if !python_exe_target.is_file() {
        let url = format!("https://www.python.org/ftp/python/{ver}/python-{ver}-amd64.exe");
        let installer_path = std::env::temp_dir().join(format!("python-{ver}-amd64.exe"));
        let _ = app.emit("flash-log", format!("[PYTHON] Downloading {url}..."));

        let app_clone = app.clone();
        download_binary_file(&url, &installer_path, move |progress| {
            let _ = app_clone.emit("toolchain-progress", &progress);
        })
        .await
        .map_err(|e| e.to_string())?;

        let app_for_blocking = app.clone();
        let installer_owned = installer_path.clone();
        let target_owned = target_dir.clone();
        let installed_py = tokio::task::spawn_blocking(move || {
            install_python_from_installer(&installer_owned, &target_owned, |line| {
                let _ = app_for_blocking.emit("flash-log", &line);
            })
        })
        .await
        .map_err(|e| e.to_string())?
        .map_err(|e| e.to_string())?;

        let _ = tokio::fs::remove_file(&installer_path).await;

        let app_for_pio = app.clone();
        return tokio::task::spawn_blocking(move || {
            install_pio_with_python_exe(&installed_py, |line| {
                let _ = app_for_pio.emit("flash-log", &line);
            })
        })
        .await
        .map_err(|e| e.to_string())?
        .map_err(|e| e.to_string());
    }

    let app_for_pio = app.clone();
    tokio::task::spawn_blocking(move || {
        install_pio_with_python_exe(&python_exe_target, |line| {
            let _ = app_for_pio.emit("flash-log", &line);
        })
    })
    .await
    .map_err(|e| e.to_string())?
    .map_err(|e| e.to_string())
}

#[tauri::command]
fn read_text_file(path: String) -> Result<String, String> {
    std::fs::read_to_string(path.trim()).map_err(|e| e.to_string())
}

#[tauri::command]
fn assemble_source(source: String, arch: String) -> Result<openfpga_asm::AsmProgram, String> {
    let asm_arch = match arch.trim().to_ascii_lowercase().as_str() {
        "rv16" | "rv16i" | "rv16i_lite" | "rv16i-lite" => openfpga_asm::AsmArch::Rv16iLite,
        _ => openfpga_asm::AsmArch::Rv32i,
    };
    openfpga_asm::assemble(&source, asm_arch).map_err(|e| e.to_string())
}

#[tauri::command]
fn load_program_uart(
    state: State<'_, SharedState>,
    words: Vec<u32>,
) -> Result<usize, String> {
    let guard = state.lock().map_err(|e| e.to_string())?;
    let Some(session) = guard.hil_session.as_ref() else {
        return Err("No active HIL serial connection. Connect to COM port first.".to_string());
    };
    if !session.is_ascii_mode() {
        return Err(
            "Active connection does not support ASCII LOADB (switch to FRDM-MCXA156 UART or check connection)."
                .to_string(),
        );
    }
    for (addr, word) in words.iter().enumerate() {
        let cmd = format!("LOADB:{:02X}:{:08X}", addr & 0xFF, word);
        session.send_ascii_command(cmd);
    }
    Ok(words.len())
}

#[tauri::command]
fn read_register_uart(state: State<'_, SharedState>, reg_index: u8) -> Result<(), String> {
    let guard = state.lock().map_err(|e| e.to_string())?;
    let Some(session) = guard.hil_session.as_ref() else {
        return Err("No active HIL serial connection. Connect to COM port first.".to_string());
    };
    if !session.is_ascii_mode() {
        return Err(
            "Active connection does not support ASCII REG read (switch to FRDM-MCXA156 UART)."
                .to_string(),
        );
    }
    session.send_ascii_command(format!("REG:{}", reg_index & 0x1F));
    Ok(())
}

fn parse_dut_bug_mode(inject_bug: Option<bool>, raw: Option<&str>) -> openfpga_asm::DutBugMode {
    match raw.map(str::trim).map(str::to_ascii_lowercase).as_deref() {
        Some("flip_alu_lsb") | Some("alu") => openfpga_asm::DutBugMode::FlipAluLsb,
        Some("skip_branch") | Some("branch") => openfpga_asm::DutBugMode::SkipBranch,
        Some("wrong_store_offset") | Some("store") => openfpga_asm::DutBugMode::WrongStoreOffset,
        Some("corrupt_pc_step") | Some("pc") => openfpga_asm::DutBugMode::CorruptPcStep,
        Some("none") | Some("") => openfpga_asm::DutBugMode::None,
        _ if inject_bug.unwrap_or(false) => openfpga_asm::DutBugMode::FlipAluLsb,
        _ => openfpga_asm::DutBugMode::None,
    }
}

#[tauri::command]
fn run_rv32_lockstep_fuzz(
    source: Option<String>,
    words: Option<Vec<u32>>,
    max_cycles: Option<u64>,
    inject_bug: Option<bool>,
    bug_mode: Option<String>,
    bug_cycle: Option<u64>,
) -> Result<openfpga_asm::LockstepFuzzReport, String> {
    let program_words = if let Some(w) = words.filter(|v| !v.is_empty()) {
        w
    } else if let Some(src) = source.filter(|s| !s.trim().is_empty()) {
        openfpga_asm::assemble(&src, openfpga_asm::AsmArch::Rv32i)
            .map_err(|e| e.to_string())?
            .words
    } else {
        openfpga_asm::assemble(
            openfpga_asm::DEFAULT_LOCKSTEP_SMOKE_ASM,
            openfpga_asm::AsmArch::Rv32i,
        )
        .map_err(|e| e.to_string())?
        .words
    };
    let mode = parse_dut_bug_mode(inject_bug, bug_mode.as_deref());
    let cycles = max_cycles.unwrap_or(128).clamp(1, 10_000);
    Ok(host_accel::run_rv32_lockstep_fuzz_program(
        &program_words,
        cycles,
        mode,
        bug_cycle,
    ))
}

#[tauri::command]
fn preview_virtual_inputs(
    state: State<'_, SharedState>,
    inputs_mask: u16,
) -> Result<u16, String> {
    let (hdl_source, file_ext, in_bits, out_bits, mapped_bits, epoch, cached) = {
        let guard = state.lock().map_err(|e| e.to_string())?;
        let ctx = guard.mock_context.lock().map_err(|e| e.to_string())?;
        let epoch = host_accel::compute_preview_epoch(
            ctx.generation,
            &ctx.hdl_source,
            &ctx.file_ext,
            &ctx.input_port_bits,
            &ctx.output_port_bits,
            ctx.mapped_output_bits,
        );
        let cached = guard.host_accel.get_cached_preview(epoch, inputs_mask);
        (
            ctx.hdl_source.clone(),
            ctx.file_ext.clone(),
            ctx.input_port_bits.clone(),
            ctx.output_port_bits.clone(),
            ctx.mapped_output_bits,
            epoch,
            cached,
        )
    };

    if let Some(hit) = cached {
        return Ok(hit);
    }

    let preview_mask = host_accel::evaluate_preview_outputs_mask(
        &hdl_source,
        &file_ext,
        &in_bits,
        &out_bits,
        mapped_bits,
        inputs_mask,
    );

    if let Ok(mut guard) = state.lock() {
        guard
            .host_accel
            .put_cached_preview(epoch, inputs_mask, preview_mask);
    }
    Ok(preview_mask)
}

#[tauri::command]
fn get_host_accel_status(state: State<'_, SharedState>) -> Result<host_accel::TurboHostStatus, String> {
    let guard = state.lock().map_err(|e| e.to_string())?;
    Ok(guard.host_accel.status())
}

#[tauri::command]
fn set_turbo_host_mode(
    app: AppHandle,
    state: State<'_, SharedState>,
    enabled: bool,
) -> Result<host_accel::TurboHostStatus, String> {
    let status = {
        let mut guard = state.lock().map_err(|e| e.to_string())?;
        guard.host_accel.turbo_enabled = enabled;
        guard.host_accel.status()
    };
    let _ = app.emit("host-accel-changed", &status);
    Ok(status)
}

#[tauri::command]
fn set_split_brain_mode(
    app: AppHandle,
    state: State<'_, SharedState>,
    enabled: bool,
) -> Result<host_accel::TurboHostStatus, String> {
    let status = {
        let mut guard = state.lock().map_err(|e| e.to_string())?;
        guard.host_accel.split_brain_enabled = enabled;
        if enabled {
            guard.host_accel.turbo_enabled = true;
        }
        guard.host_accel.status()
    };
    let _ = app.emit("host-accel-changed", &status);
    Ok(status)
}

#[tauri::command]
fn step_host_batch(
    app: AppHandle,
    state: State<'_, SharedState>,
    inputs_mask: u16,
    batch_cycles: u64,
) -> Result<host_accel::TurboHostStatus, String> {
    let (hdl_source, file_ext, in_bits, out_bits, threads, split_brain, session_cmd) = {
        let guard = state.lock().map_err(|e| e.to_string())?;
        let ctx = guard.mock_context.lock().map_err(|e| e.to_string())?;
        (
            ctx.hdl_source.clone(),
            ctx.file_ext.clone(),
            ctx.input_port_bits.clone(),
            ctx.output_port_bits.clone(),
            guard.host_accel.worker_threads,
            guard.host_accel.split_brain_enabled,
            guard.hil_session.is_some(),
        )
    };

    if hdl_source.trim().is_empty() {
        return Err(
            "No HDL source loaded in simulation context. Validate XDC or edit HDL before stepping Turbo Host."
                .to_string(),
        );
    }

    let (mut out_mask, executed) = host_accel::run_parallel_host_batch(
        &hdl_source,
        &file_ext,
        &in_bits,
        &out_bits,
        inputs_mask,
        batch_cycles.max(1),
        threads,
    );

    let (status, cycle_now) = {
        let mut guard = state.lock().map_err(|e| e.to_string())?;
        // Seed cycle-0 baseline snapshot before advancing so Step Back (-1000) works from cycle 1000.
        if guard.host_accel.snapshots.is_empty() && guard.host_accel.total_host_cycles == 0 {
            guard.host_accel.maybe_record_snapshot(0, inputs_mask, 0);
        }
        if let Some(fault) = guard.host_accel.active_fault.clone() {
            if guard.host_accel.total_host_cycles + executed >= fault.target_cycle {
                if let Some((_, bit)) = out_bits
                    .iter()
                    .find(|(n, _)| n.eq_ignore_ascii_case(&fault.net_name))
                {
                    out_mask = host_accel::apply_fault_to_mask(out_mask, *bit, fault.kind);
                }
            }
        }
        guard.host_accel.total_host_cycles = guard.host_accel.total_host_cycles.wrapping_add(executed);
        let cyc = guard.host_accel.total_host_cycles;
        guard.host_accel.maybe_record_snapshot(cyc, inputs_mask, out_mask);
        if split_brain && session_cmd {
            if let Some(sess) = &guard.hil_session {
                sess.send_ascii_command(format!("IN:{inputs_mask:04X}"));
            }
        }
        (guard.host_accel.status(), cyc)
    };

    let frame = DeviceTelemetryFrame {
        seq: (cycle_now & 0xFFFF) as u16,
        outputs_mask: out_mask,
        physical_inputs_mask: inputs_mask,
        sim_cycles: cycle_now,
        status_flags: 1,
    };
    let _ = app.emit("hil-telemetry", &frame);
    let _ = app.emit("host-accel-changed", &status);
    Ok(status)
}

#[tauri::command]
fn get_timeline_snapshots(
    state: State<'_, SharedState>,
) -> Result<Vec<host_accel::CycleSnapshot>, String> {
    let guard = state.lock().map_err(|e| e.to_string())?;
    Ok(guard.host_accel.snapshots.iter().cloned().collect())
}

#[tauri::command]
fn rewind_to_cycle(
    app: AppHandle,
    state: State<'_, SharedState>,
    target_cycle: u64,
) -> Result<host_accel::CycleSnapshot, String> {
    let (snap, status) = {
        let mut guard = state.lock().map_err(|e| e.to_string())?;
        let snap = guard
            .host_accel
            .rewind_and_fork(target_cycle)
            .ok_or_else(|| "No recorded snapshot at or before target cycle.".to_string())?;
        (snap, guard.host_accel.status())
    };
    let frame = DeviceTelemetryFrame {
        seq: (snap.cycle & 0xFFFF) as u16,
        outputs_mask: snap.outputs_mask,
        physical_inputs_mask: snap.inputs_mask,
        sim_cycles: snap.cycle,
        status_flags: 1,
    };
    let _ = app.emit("hil-telemetry", &frame);
    let _ = app.emit("host-accel-changed", &status);
    let _ = app.emit("virtual-inputs-changed", snap.inputs_mask);
    Ok(snap)
}

#[tauri::command]
fn inject_fault(
    state: State<'_, SharedState>,
    net_name: String,
    kind: host_accel::FaultKind,
    target_cycle: u64,
) -> Result<(), String> {
    let mut guard = state.lock().map_err(|e| e.to_string())?;
    guard.host_accel.active_fault = Some(host_accel::FaultSpec {
        net_name,
        kind,
        target_cycle,
    });
    Ok(())
}

#[tauri::command]
fn clear_injected_fault(state: State<'_, SharedState>) -> Result<(), String> {
    let mut guard = state.lock().map_err(|e| e.to_string())?;
    guard.host_accel.active_fault = None;
    Ok(())
}

#[tauri::command]
fn run_fault_sweep(
    state: State<'_, SharedState>,
    inputs_mask: u16,
    nets: Vec<String>,
) -> Result<host_accel::FaultSweepReport, String> {
    let (hdl_source, file_ext, in_bits, out_bits, threads) = {
        let guard = state.lock().map_err(|e| e.to_string())?;
        let ctx = guard.mock_context.lock().map_err(|e| e.to_string())?;
        (
            ctx.hdl_source.clone(),
            ctx.file_ext.clone(),
            ctx.input_port_bits.clone(),
            ctx.output_port_bits.clone(),
            guard.host_accel.worker_threads,
        )
    };
    if hdl_source.trim().is_empty() {
        return Err(
            "No HDL source loaded. Open a project or validate XDC before running Chaos Sweep."
                .to_string(),
        );
    }
    if out_bits.is_empty() {
        return Err(
            "No mapped output ports in active XDC. Run XDC validation with output pins before Chaos Sweep."
                .to_string(),
        );
    }
    Ok(host_accel::run_parallel_fault_sweep(
        &hdl_source,
        &file_ext,
        &in_bits,
        &out_bits,
        inputs_mask,
        &nets,
        threads,
    ))
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(Arc::new(Mutex::new(AppState::default())))
        .invoke_handler(tauri::generate_handler![
            get_toolchain_status,
            install_toolchain_from_url,
            import_offline_toolchain,
            check_ghdl_toolchain,
            install_ghdl_from_url,
            check_arm_toolchain,
            set_arm_toolchain_path,
            install_arm_toolchain,
            install_pyocd,
            delete_yosys_toolchain,
            delete_ghdl_toolchain,
            delete_arm_toolchain,
            delete_pyocd,
            delete_pio_toolchain,
            get_active_drc,
            validate_xdc,
            run_synthesis_and_sta,
            generate_rtl_schematic,
            run_hdl_testbench,
            arm_ila_trigger,
            stop_ila_capture,
            get_ila_capture,
            simulate_forced_stimulus,
            run_immediate_ila_capture,
            save_waveform_png,
            save_waveform_vcd,
            create_project,
            open_project,
            add_project_file,
            save_project_file,
            set_top_module,
            build_and_flash_esp32,
            detect_real_fpgas,
            program_real_fpga,
            import_custom_xdc,
            check_pio_toolchain,
            install_pio_toolchain,
            install_python_and_pio,
            read_text_file,
            assemble_source,
            load_program_uart,
            read_register_uart,
            run_rv32_lockstep_fuzz,
            preview_virtual_inputs,
            get_host_accel_status,
            set_turbo_host_mode,
            set_split_brain_mode,
            step_host_batch,
            get_timeline_snapshots,
            rewind_to_cycle,
            inject_fault,
            clear_injected_fault,
            run_fault_sweep,
            scan_serial_ports,
            list_serial_ports,
            get_mock_mode,
            set_mock_mode,
            get_target_mode,
            set_target_mode,
            sync_mock_hdl,
            set_virtual_override,
            release_virtual_override,
            connect_hil,
            disconnect_hil,
            update_virtual_inputs,
        ])
        .run(tauri::generate_context!())
        .expect("error while running OpenFPGA-ESP");
}
