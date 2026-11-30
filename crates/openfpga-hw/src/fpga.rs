use serde::{Deserialize, Serialize};
use std::env;
use std::ffi::OsString;
use std::path::{Path, PathBuf};
use std::process::Command;
use thiserror::Error;

/// Information about a JTAG-connected FPGA detected by `openFPGALoader --detect`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct FpgaDeviceInfo {
    pub index: usize,
    pub cable: String,
    pub family: String,
    pub device: String,
    pub idcode: String,
}

/// Result of running `openFPGALoader --detect`, including raw log output when
/// no cable is attached.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct FpgaDetectResult {
    pub devices: Vec<FpgaDeviceInfo>,
    pub raw_log: String,
}

#[derive(Debug, Error)]
pub enum HwError {
    #[error("openFPGALoader executable not found under `{0}`")]
    ToolMissing(String),

    #[error("bitstream file not found at `{0}`")]
    BitstreamNotFound(PathBuf),

    #[error("failed to spawn `{executable}`: {source}")]
    SpawnFailed {
        executable: PathBuf,
        #[source]
        source: std::io::Error,
    },

    #[error("openFPGALoader failed (exit code {exit_code:?}):\n{log}")]
    CommandFailed {
        exit_code: Option<i32>,
        log: String,
    },
}

fn build_oss_child_path(oss_root: &Path) -> Option<OsString> {
    let mut paths = vec![oss_root.join("bin"), oss_root.join("lib")];
    if let Some(existing) = env::var_os("PATH") {
        paths.extend(env::split_paths(&existing));
    }
    env::join_paths(paths).ok()
}

fn find_openfpga_loader(oss_root: &Path) -> Result<PathBuf, HwError> {
    for candidate in [
        oss_root.join("bin").join("openFPGALoader.exe"),
        oss_root.join("bin").join("openFPGALoader"),
        oss_root.join("openFPGALoader.exe"),
        oss_root.join("openFPGALoader"),
    ] {
        if candidate.is_file() {
            return Ok(candidate);
        }
    }
    Err(HwError::ToolMissing(oss_root.display().to_string()))
}

/// Parse `openFPGALoader --detect` stdout/stderr into structured [`FpgaDeviceInfo`] entries.
pub fn parse_openfpgaloader_detect(output: &str) -> Vec<FpgaDeviceInfo> {
    let mut devices = Vec::new();
    let mut active_cable = String::from("JTAG");
    let mut current: Option<FpgaDeviceInfo> = None;

    for raw_line in output.lines() {
        let line = raw_line.trim();
        if line.is_empty() {
            continue;
        }
        let lower = line.to_ascii_lowercase();

        if lower.starts_with("cable ") || lower.contains("ftdi") || lower.contains("digilent") {
            if !lower.starts_with("index ") && !lower.starts_with("idcode ") {
                if let Some(rest) = line.split(':').nth(1) {
                    let trimmed = rest.trim();
                    if !trimmed.is_empty() {
                        active_cable = trimmed.to_string();
                    }
                }
            }
        }

        if let Some(rest) = lower.strip_prefix("index ") {
            if let Some(dev) = current.take() {
                devices.push(dev);
            }
            let idx_str = rest.trim_end_matches(':').trim();
            let index = idx_str.parse::<usize>().unwrap_or(devices.len());
            current = Some(FpgaDeviceInfo {
                index,
                cable: active_cable.clone(),
                family: String::new(),
                device: String::new(),
                idcode: String::new(),
            });
            continue;
        }

        if let Some(dev) = current.as_mut() {
            if let Some(val) = line.strip_prefix("idcode").or_else(|| line.strip_prefix("IDCODE")) {
                dev.idcode = val.trim().trim_start_matches(':').trim().to_string();
            } else if let Some(val) = line.strip_prefix("family").or_else(|| line.strip_prefix("Family")) {
                dev.family = val.trim().trim_start_matches(':').trim().to_string();
            } else if let Some(val) = line
                .strip_prefix("model")
                .or_else(|| line.strip_prefix("Model"))
                .or_else(|| line.strip_prefix("device"))
            {
                dev.device = val.trim().trim_start_matches(':').trim().to_string();
            } else if let Some(val) = line.strip_prefix("manufacturer") {
                if dev.family.is_empty() {
                    dev.family = val.trim().trim_start_matches(':').trim().to_string();
                }
            }
        }
    }

    if let Some(dev) = current.take() {
        devices.push(dev);
    }

    devices
}

/// Invoke `openFPGALoader.exe --detect` and return detected devices + raw log output.
pub fn detect_jtag_devices(oss_root: &Path) -> Result<FpgaDetectResult, HwError> {
    let exe = find_openfpga_loader(oss_root)?;
    let mut cmd = Command::new(&exe);
    if let Some(child_path) = build_oss_child_path(oss_root) {
        cmd.env("PATH", child_path);
    }
    cmd.arg("--detect");

    let output = cmd.output().map_err(|source| HwError::SpawnFailed {
        executable: exe,
        source,
    })?;

    let stdout = String::from_utf8_lossy(&output.stdout);
    let stderr = String::from_utf8_lossy(&output.stderr);
    let mut raw_log = String::new();
    if !stdout.is_empty() {
        raw_log.push_str(&stdout);
    }
    if !stderr.is_empty() {
        if !raw_log.is_empty() && !raw_log.ends_with('\n') {
            raw_log.push('\n');
        }
        raw_log.push_str(&stderr);
    }

    let devices = parse_openfpgaloader_detect(&raw_log);
    Ok(FpgaDetectResult { devices, raw_log })
}

/// Program a real FPGA bitstream (`.bit`, `.bin`, `.fs`) via `openFPGALoader.exe`.
pub fn program_fpga_bitstream(
    oss_root: &Path,
    bitstream_path: &Path,
    board: Option<&str>,
    cable: Option<&str>,
    write_flash: bool,
) -> Result<String, HwError> {
    if !bitstream_path.is_file() {
        return Err(HwError::BitstreamNotFound(bitstream_path.to_path_buf()));
    }

    let exe = find_openfpga_loader(oss_root)?;
    let mut cmd = Command::new(&exe);
    if let Some(child_path) = build_oss_child_path(oss_root) {
        cmd.env("PATH", child_path);
    }

    if let Some(b) = board.map(str::trim).filter(|s| !s.is_empty() && *s != "auto") {
        cmd.arg("-b").arg(b);
    }
    if let Some(c) = cable.map(str::trim).filter(|s| !s.is_empty()) {
        cmd.arg("-c").arg(c);
    }
    if write_flash {
        cmd.arg("-f");
    }
    cmd.arg(bitstream_path);

    let output = cmd.output().map_err(|source| HwError::SpawnFailed {
        executable: exe,
        source,
    })?;

    let stdout = String::from_utf8_lossy(&output.stdout);
    let stderr = String::from_utf8_lossy(&output.stderr);
    let mut log = String::new();
    if !stdout.is_empty() {
        log.push_str(&stdout);
    }
    if !stderr.is_empty() {
        if !log.is_empty() && !log.ends_with('\n') {
            log.push('\n');
        }
        log.push_str(&stderr);
    }

    if !output.status.success() {
        return Err(HwError::CommandFailed {
            exit_code: output.status.code(),
            log,
        });
    }

    Ok(log)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parse_sample_openfpgaloader_detect_output() {
        let sample = r#"
Jtag frequency : requested 6.00MHz -> real 6.00MHz
cable: digilent_hs2
index 0:
    idcode 0x362d093
    manufacturer xilinx
    family artix7
    model xc7a35t
    irlength 6
index 1:
    idcode 0x23727093
    manufacturer xilinx
    family zynq7000
    model xc7z020
    irlength 6
"#;
        let devices = parse_openfpgaloader_detect(sample);
        assert_eq!(devices.len(), 2);
        assert_eq!(devices[0].index, 0);
        assert_eq!(devices[0].cable, "digilent_hs2");
        assert_eq!(devices[0].idcode, "0x362d093");
        assert_eq!(devices[0].family, "artix7");
        assert_eq!(devices[0].device, "xc7a35t");

        assert_eq!(devices[1].index, 1);
        assert_eq!(devices[1].idcode, "0x23727093");
        assert_eq!(devices[1].family, "zynq7000");
        assert_eq!(devices[1].device, "xc7z020");
    }
}
