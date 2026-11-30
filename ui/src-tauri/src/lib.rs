mod mock_hil;

use mock_hil::MockHilDeviceStream;
use openfpga_hw::{
    apply_input_arbitration, list_esp32_s3_ports, ClockControl, EspPortInfo, HilSession,
    HostInputFrame,
};
use openfpga_sta::{
    parse_rtl_json, parse_yosys_json, run_sta, run_sta_with_xdc, select_module, RtlGraph,
    StaReport, YosysConfig, YosysRunner,
};
use openfpga_toolchain::{
    check_oss_cad_suite, default_managed_root, download_and_install_oss_cad_suite,
    import_offline_archive, resolve_yosys_path, ToolchainStatus,
};
use openfpga_wave::{run_testbench, IlaCaptureBuffer, IlaConfig, SimulationResult, WaveformData};
use openfpga_xdc::DrcReport;
use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use tauri::{AppHandle, Emitter, State, Window};

#[derive(Default)]
pub struct AppState {
    pub active_drc: Option<DrcReport>,
    pub active_sta: Option<StaReport>,
    pub hil_session: Option<HilSession>,
    pub telemetry_task: Option<tauri::async_runtime::JoinHandle<()>>,
    pub input_seq: u16,
    pub ila_buffer: IlaCaptureBuffer,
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
    let yosys_path =
        import_offline_archive(&root, PathBuf::from(&archive_path).as_path(), move |progress| {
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
fn get_active_drc(state: State<'_, SharedState>) -> Result<Option<DrcReport>, String> {
    let guard = state.lock().map_err(|e| e.to_string())?;
    Ok(guard.active_drc.clone())
}

#[tauri::command]
fn validate_xdc(
    app: AppHandle,
    state: State<'_, SharedState>,
    xdc_text: String,
) -> Result<DrcReport, String> {
    let report = openfpga_xdc::validate_xdc(&xdc_text).map_err(|e| e.to_string())?;
    {
        let mut guard = state.lock().map_err(|e| e.to_string())?;
        guard.active_drc = Some(report.clone());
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
        yosys_path: Some(yosys_path),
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
fn list_serial_ports() -> Vec<EspPortInfo> {
    list_esp32_s3_ports()
}

#[tauri::command]
fn connect_hil(
    app: AppHandle,
    state: State<'_, SharedState>,
    port_name: Option<String>,
    mock_mode: bool,
) -> Result<(), String> {
    disconnect_internal(&state)?;

    let session = if mock_mode {
        HilSession::start(MockHilDeviceStream::new())
    } else {
        let port = port_name
            .filter(|s| !s.trim().is_empty())
            .ok_or_else(|| "Select a COM port or enable Mock HIL mode.".to_string())?;
        HilSession::connect_serial(&port, 115_200).map_err(|e| e.to_string())?
    };

    let mut rx = session.subscribe_telemetry();
    let shared_for_task = Arc::clone(&state);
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
                    let _ = app.emit("ila-triggered", &wf);
                }
                if app.emit("hil-telemetry", &frame).is_err() {
                    break;
                }
            }
        }
    });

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
    state: State<'_, SharedState>,
    virtual_inputs_mask: u16,
    clock_control: u8,
    target_hz: u32,
) -> Result<(), String> {
    let mut guard = state.lock().map_err(|e| e.to_string())?;
    let arbitrated_mask = match &guard.active_drc {
        Some(drc) => apply_input_arbitration(drc, virtual_inputs_mask),
        None => virtual_inputs_mask,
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
        yosys_path: Some(yosys_path),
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

    run_testbench(oss_root, &hdl_source, &tb_source, &file_ext, &top_tb).map_err(|e| e.to_string())
}

#[tauri::command]
fn arm_ila_trigger(state: State<'_, SharedState>, config: IlaConfig) -> Result<(), String> {
    let mut guard = state.lock().map_err(|e| e.to_string())?;
    guard.ila_buffer.arm(config);
    Ok(())
}

#[tauri::command]
fn get_ila_capture(state: State<'_, SharedState>) -> Result<Option<WaveformData>, String> {
    let guard = state.lock().map_err(|e| e.to_string())?;
    Ok(guard.ila_buffer.take_waveform())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(Arc::new(Mutex::new(AppState::default())))
        .invoke_handler(tauri::generate_handler![
            get_toolchain_status,
            install_toolchain_from_url,
            import_offline_toolchain,
            get_active_drc,
            validate_xdc,
            run_synthesis_and_sta,
            generate_rtl_schematic,
            run_hdl_testbench,
            arm_ila_trigger,
            get_ila_capture,
            list_serial_ports,
            connect_hil,
            disconnect_hil,
            update_virtual_inputs,
        ])
        .run(tauri::generate_context!())
        .expect("error while running OpenFPGA-ESP");
}
