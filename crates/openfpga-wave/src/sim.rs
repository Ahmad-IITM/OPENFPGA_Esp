use crate::vcd::{parse_vcd, WaveError, WaveformData};
use serde::{Deserialize, Serialize};
use std::env;
use std::ffi::OsString;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::time::{SystemTime, UNIX_EPOCH};

/// Result of running an HDL testbench with `iverilog`/`vvp` or `ghdl`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct SimulationResult {
    pub passed: bool,
    pub log: String,
    pub waveform: Option<WaveformData>,
}

/// Prepend `<oss_root>/bin` and `<oss_root>/lib` to child `PATH` so Windows
/// resolves bundled DLLs cleanly.
fn build_oss_child_path(oss_root: &Path) -> Option<OsString> {
    let mut paths = vec![oss_root.join("bin"), oss_root.join("lib")];
    if let Some(existing) = env::var_os("PATH") {
        paths.extend(env::split_paths(&existing));
    }
    env::join_paths(paths).ok()
}

fn find_tool(oss_root: &Path, exe_name: &str) -> Result<PathBuf, WaveError> {
    let candidates = [
        oss_root.join("bin").join(format!("{exe_name}.exe")),
        oss_root.join("bin").join(exe_name),
        oss_root.join(format!("{exe_name}.exe")),
        oss_root.join(exe_name),
    ];
    for c in candidates {
        if c.is_file() {
            return Ok(c);
        }
    }
    Err(WaveError::SimulationToolMissing(format!(
        "{exe_name} not found under {}",
        oss_root.display()
    )))
}

fn run_cmd(
    exe: &Path,
    args: &[&str],
    cwd: &Path,
    oss_root: &Path,
) -> Result<(bool, String), WaveError> {
    let mut cmd = Command::new(exe);
    cmd.current_dir(cwd);
    if let Some(child_path) = build_oss_child_path(oss_root) {
        cmd.env("PATH", child_path);
    }
    cmd.args(args);

    let output = cmd.output()?;
    let stdout = String::from_utf8_lossy(&output.stdout);
    let stderr = String::from_utf8_lossy(&output.stderr);
    let mut combined = String::new();
    if !stdout.is_empty() {
        combined.push_str(&stdout);
    }
    if !stderr.is_empty() {
        if !combined.is_empty() && !combined.ends_with('\n') {
            combined.push('\n');
        }
        combined.push_str(&stderr);
    }
    if !output.status.success() && combined.trim().is_empty() {
        combined = format!(
            "Process `{}` exited with status {:?} (no stdout/stderr)",
            exe.display(),
            output.status.code()
        );
    }
    Ok((output.status.success(), combined))
}

/// Compile and run an HDL testbench using `iverilog`+`vvp` (Verilog/SV) or `ghdl` (VHDL).
///
/// Locates any `.vcd` file generated in the working directory and parses it into [`WaveformData`].
pub fn run_testbench(
    oss_root: &Path,
    design_src: &str,
    tb_src: &str,
    file_ext: &str,
    top_tb: &str,
) -> Result<SimulationResult, WaveError> {
    let nonce = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    let work_dir = env::temp_dir().join(format!("openfpga_wave_sim_{nonce}"));
    fs::create_dir_all(&work_dir)?;

    let ext = file_ext.trim_start_matches('.').to_ascii_lowercase();
    let is_vhdl = ext == "vhd" || ext == "vhdl";

    let mut full_log = String::new();
    let passed = if is_vhdl {
        let design_path = work_dir.join("design.vhd");
        let tb_path = work_dir.join(format!("{top_tb}.vhd"));
        fs::write(&design_path, design_src)?;
        fs::write(&tb_path, tb_src)?;

        let ghdl = find_tool(oss_root, "ghdl")?;
        let (ok_a1, log_a1) = run_cmd(&ghdl, &["-a", "design.vhd"], &work_dir, oss_root)?;
        full_log.push_str(&log_a1);
        if !ok_a1 {
            let _ = fs::remove_dir_all(&work_dir);
            return Ok(SimulationResult {
                passed: false,
                log: full_log,
                waveform: None,
            });
        }

        let tb_file = format!("{top_tb}.vhd");
        let (ok_a2, log_a2) = run_cmd(&ghdl, &["-a", &tb_file], &work_dir, oss_root)?;
        full_log.push_str(&log_a2);
        if !ok_a2 {
            let _ = fs::remove_dir_all(&work_dir);
            return Ok(SimulationResult {
                passed: false,
                log: full_log,
                waveform: None,
            });
        }

        let (ok_e, log_e) = run_cmd(&ghdl, &["-e", top_tb], &work_dir, oss_root)?;
        full_log.push_str(&log_e);
        if !ok_e {
            let _ = fs::remove_dir_all(&work_dir);
            return Ok(SimulationResult {
                passed: false,
                log: full_log,
                waveform: None,
            });
        }

        let (ok_r, log_r) =
            run_cmd(&ghdl, &["-r", top_tb, "--vcd=dump.vcd"], &work_dir, oss_root)?;
        full_log.push_str(&log_r);
        ok_r
    } else {
        let clean_ext = if ext == "v" { "v" } else { "sv" };
        let design_file = format!("design.{clean_ext}");
        let tb_file = format!("{top_tb}.{clean_ext}");
        fs::write(work_dir.join(&design_file), design_src)?;
        fs::write(work_dir.join(&tb_file), tb_src)?;

        let iverilog = find_tool(oss_root, "iverilog")?;
        let vvp = find_tool(oss_root, "vvp")?;

        let (ok_comp, log_comp) = run_cmd(
            &iverilog,
            &["-g2012", "-o", "sim.vvp", &design_file, &tb_file],
            &work_dir,
            oss_root,
        )?;
        full_log.push_str(&log_comp);
        if !ok_comp {
            let _ = fs::remove_dir_all(&work_dir);
            return Ok(SimulationResult {
                passed: false,
                log: full_log,
                waveform: None,
            });
        }

        let (ok_run, log_run) = run_cmd(&vvp, &["sim.vvp"], &work_dir, oss_root)?;
        full_log.push_str(&log_run);
        ok_run
    };

    // Locate any generated .vcd file (preferring dump.vcd)
    let mut vcd_path = work_dir.join("dump.vcd");
    if !vcd_path.is_file() {
        if let Ok(entries) = fs::read_dir(&work_dir) {
            for entry in entries.flatten() {
                let p = entry.path();
                if p.extension().and_then(|e| e.to_str()) == Some("vcd") {
                    vcd_path = p;
                    break;
                }
            }
        }
    }

    let waveform = if vcd_path.is_file() {
        let vcd_raw = fs::read_to_string(&vcd_path)?;
        Some(parse_vcd(&vcd_raw)?)
    } else {
        None
    };

    let _ = fs::remove_dir_all(&work_dir);

    Ok(SimulationResult {
        passed,
        log: full_log,
        waveform,
    })
}
