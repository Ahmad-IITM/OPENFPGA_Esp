use openfpga_sta::YosysRunner;
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};

/// Installation status of the managed `oss-cad-suite` toolchain.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub enum ToolchainStatus {
    Ready {
        root_dir: PathBuf,
        yosys_path: PathBuf,
    },
    NotInstalled,
}

/// Resolve the default managed toolchain root directory.
///
/// On Windows this resolves to `%LOCALAPPDATA%\OpenFPGA-ESP\toolchains\`.
pub fn default_managed_root() -> PathBuf {
    if let Ok(local_app_data) = std::env::var("LOCALAPPDATA") {
        PathBuf::from(local_app_data)
            .join("OpenFPGA-ESP")
            .join("toolchains")
    } else {
        std::env::temp_dir()
            .join("OpenFPGA-ESP")
            .join("toolchains")
    }
}

/// Verify whether `oss-cad-suite/bin/yosys.exe` or `bin/yosys.exe` (or non-Windows `yosys`) exists under `root`.
pub fn check_oss_cad_suite(root: &Path) -> ToolchainStatus {
    let nested_root = root.join("oss-cad-suite");
    for base_dir in [nested_root.as_path(), root] {
        let bin_dir = base_dir.join("bin");
        for candidate in [bin_dir.join("yosys.exe"), bin_dir.join("yosys")] {
            if candidate.is_file() {
                return ToolchainStatus::Ready {
                    root_dir: base_dir.to_path_buf(),
                    yosys_path: candidate,
                };
            }
        }
    }

    ToolchainStatus::NotInstalled
}

/// Resolve the `yosys` executable path, preferring the managed toolchain under
/// `managed_root` before falling back to `OSS_CAD_SUITE_PATH` and system `PATH`.
pub fn resolve_yosys_path(managed_root: &Path) -> Option<PathBuf> {
    if let ToolchainStatus::Ready { yosys_path, .. } = check_oss_cad_suite(managed_root) {
        return Some(yosys_path);
    }

    YosysRunner::default().locate_yosys().ok()
}

/// Resolve `ghdl.exe` (or `ghdl`), checking the managed `toolchains/ghdl` directory,
/// `toolchains/oss-cad-suite/bin`, `OSS_CAD_SUITE_PATH`, and system `PATH`.
pub fn resolve_ghdl_path(managed_root: &Path) -> Option<PathBuf> {
    let ghdl_root = managed_root.join("ghdl");
    for bin_name in ["ghdl.exe", "ghdl"] {
        let direct = ghdl_root.join("bin").join(bin_name);
        if direct.is_file() {
            return Some(direct);
        }
        if let Ok(entries) = std::fs::read_dir(&ghdl_root) {
            for entry in entries.flatten() {
                let sub = entry.path().join("bin").join(bin_name);
                if sub.is_file() {
                    return Some(sub);
                }
            }
        }
    }

    let yosys_exe = resolve_yosys_path(managed_root);
    YosysRunner::default().locate_ghdl(yosys_exe.as_deref())
}
