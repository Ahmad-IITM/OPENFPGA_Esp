use crate::downloader::{download_binary_file, ToolchainError, ToolchainProgress, ToolchainStage};
use serde::{Deserialize, Serialize};
use std::env;
use std::fs;
use std::io::{BufRead, BufReader};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};

/// Detection status for the ARM GNU Embedded Toolchain (`arm-none-eabi-g++`),
/// `arm-none-eabi-objcopy`, and `pyocd` (`mcxa156` CMSIS pack) for NXP FRDM-MCXA156.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ArmToolchainStatus {
    pub arm_gcc_installed: bool,
    pub arm_gcc_path: Option<String>,
    pub arm_objcopy_path: Option<String>,
    pub arm_gcc_version: Option<String>,
    pub pyocd_installed: bool,
    pub pyocd_path: Option<String>,
    pub pyocd_version: Option<String>,
    pub mcxa156_pack_installed: bool,
    pub custom_arm_bin_dir: Option<String>,
}

fn push_if_file(list: &mut Vec<PathBuf>, p: PathBuf) {
    if p.is_file() && !list.iter().any(|x| x == &p) {
        list.push(p);
    }
}

fn collect_wildcard_bin_dirs(base: &Path, prefix_lower: Option<&str>, out: &mut Vec<PathBuf>) {
    let Ok(entries) = fs::read_dir(base) else {
        return;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        if !path.is_dir() {
            continue;
        }
        if let Some(pref) = prefix_lower {
            let name = entry.file_name().to_string_lossy().to_ascii_lowercase();
            if !name.starts_with(pref) {
                continue;
            }
        }
        let bin = path.join("bin");
        if bin.is_dir() {
            out.push(bin);
        }
        // Handle nested version folder (e.g., Arm GNU Toolchain arm-none-eabi/<ver>/bin)
        if let Ok(sub) = fs::read_dir(&path) {
            for sub_entry in sub.flatten() {
                let sub_bin = sub_entry.path().join("bin");
                if sub_bin.is_dir() {
                    out.push(sub_bin);
                }
            }
        }
    }
}

/// Candidate `bin` directories to search for `arm-none-eabi-g++` and `arm-none-eabi-objcopy`.
pub fn arm_search_bin_dirs(managed_root: &Path, custom_bin_dir: Option<&str>) -> Vec<PathBuf> {
    let mut dirs = Vec::new();

    if let Some(custom) = custom_bin_dir.map(str::trim).filter(|s| !s.is_empty()) {
        let p = PathBuf::from(custom);
        if p.is_file() {
            if let Some(parent) = p.parent() {
                dirs.push(parent.to_path_buf());
            }
        } else {
            let bin = p.join("bin");
            if bin.is_dir() {
                dirs.push(bin);
            }
            dirs.push(p);
        }
    }

    let managed_arm = managed_root.join("arm-gnu-toolchain");
    if managed_arm.join("bin").is_dir() {
        dirs.push(managed_arm.join("bin"));
    }
    collect_wildcard_bin_dirs(&managed_arm, None, &mut dirs);

    if let Ok(path_var) = env::var("PATH") {
        dirs.extend(env::split_paths(&path_var));
    }

    collect_wildcard_bin_dirs(
        Path::new(r"C:\Program Files (x86)\Arm GNU Toolchain arm-none-eabi"),
        None,
        &mut dirs,
    );
    collect_wildcard_bin_dirs(
        Path::new(r"C:\Program Files\Arm GNU Toolchain arm-none-eabi"),
        None,
        &mut dirs,
    );

    if let Ok(local_app) = env::var("LOCALAPPDATA") {
        collect_wildcard_bin_dirs(
            &PathBuf::from(&local_app).join("Programs"),
            Some("arm gnu toolchain"),
            &mut dirs,
        );
    }

    if let Ok(profile) = env::var("USERPROFILE") {
        collect_wildcard_bin_dirs(
            &PathBuf::from(&profile).join(".mcuxpressotools"),
            None,
            &mut dirs,
        );
    }

    dirs
}

/// Candidate `Scripts` / `bin` directories to search for `pyocd.exe`.
pub fn pyocd_search_dirs(managed_root: &Path) -> Vec<PathBuf> {
    let mut dirs = Vec::new();
    if let Ok(path_var) = env::var("PATH") {
        dirs.extend(env::split_paths(&path_var));
    }
    if let Ok(entries) = fs::read_dir(managed_root) {
        for entry in entries.flatten() {
            let p = entry.path();
            if p.is_dir() {
                let scripts = p.join("Scripts");
                if scripts.is_dir() {
                    dirs.push(scripts);
                }
            }
        }
    }
    let pio_scripts = managed_root.join("platformio").join("penv").join("Scripts");
    if pio_scripts.is_dir() {
        dirs.push(pio_scripts);
    }
    if let Ok(local_app) = env::var("LOCALAPPDATA") {
        let py_base = PathBuf::from(&local_app).join("Programs").join("Python");
        if let Ok(entries) = fs::read_dir(py_base) {
            for entry in entries.flatten() {
                let scripts = entry.path().join("Scripts");
                if scripts.is_dir() {
                    dirs.push(scripts);
                }
            }
        }
    }
    if let Ok(appdata) = env::var("APPDATA") {
        let py_base = PathBuf::from(&appdata).join("Python");
        if let Ok(entries) = fs::read_dir(py_base) {
            for entry in entries.flatten() {
                let scripts = entry.path().join("Scripts");
                if scripts.is_dir() {
                    dirs.push(scripts);
                }
            }
        }
    }
    if let Ok(profile) = env::var("USERPROFILE") {
        let pio_user = PathBuf::from(&profile)
            .join(".platformio")
            .join("penv")
            .join("Scripts");
        if pio_user.is_dir() {
            dirs.push(pio_user);
        }
    }
    dirs
}

fn find_exe_in_dirs(dirs: &[PathBuf], exe_name: &str) -> Option<PathBuf> {
    let mut found = Vec::new();
    for dir in dirs {
        push_if_file(&mut found, dir.join(exe_name));
    }
    found.into_iter().next()
}

fn read_first_stdout_line(exe: &Path, args: &[&str]) -> Option<String> {
    let mut cmd = Command::new(exe);
    cmd.args(args)
        .env_remove("PYTHONHOME")
        .env_remove("PYTHONPATH")
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    let out = cmd.output().ok()?;
    if !out.status.success() {
        return None;
    }
    let text = String::from_utf8_lossy(&out.stdout);
    text.lines()
        .map(str::trim)
        .find(|l| !l.is_empty())
        .map(str::to_string)
}

fn check_mcxa156_pack(pyocd_exe: &Path) -> bool {
    let mut cmd = Command::new(pyocd_exe);
    cmd.args(["list", "--targets"])
        .env_remove("PYTHONHOME")
        .env_remove("PYTHONPATH")
        .stdout(Stdio::piped())
        .stderr(Stdio::null());
    if let Ok(out) = cmd.output() {
        if out.status.success() {
            let text = String::from_utf8_lossy(&out.stdout).to_ascii_lowercase();
            if text.contains("mcxa156") {
                return true;
            }
        }
    }
    false
}

fn has_cxx_config_header(gpp_exe: &Path) -> bool {
    let Some(bin_dir) = gpp_exe.parent() else {
        return false;
    };
    let Some(root) = bin_dir.parent() else {
        return false;
    };
    let cxx_base = root.join("arm-none-eabi").join("include").join("c++");
    let Ok(versions) = fs::read_dir(&cxx_base) else {
        return false;
    };
    for ver in versions.flatten() {
        let vp = ver.path();
        if vp
            .join("arm-none-eabi")
            .join("thumb")
            .join("v8-m.main+fp")
            .join("hard")
            .join("bits")
            .join("c++config.h")
            .is_file()
            || vp
                .join("arm-none-eabi")
                .join("bits")
                .join("c++config.h")
                .is_file()
        {
            return true;
        }
    }
    false
}

/// Inspect system & managed directories for `arm-none-eabi-g++`, `arm-none-eabi-objcopy`,
/// and `pyocd` (`mcxa156` CMSIS pack).
pub fn check_arm_toolchain(
    managed_root: &Path,
    custom_bin_dir: Option<&str>,
) -> ArmToolchainStatus {
    let bin_dirs = arm_search_bin_dirs(managed_root, custom_bin_dir);
    let gpp = find_exe_in_dirs(&bin_dirs, "arm-none-eabi-g++.exe");
    let objcopy = find_exe_in_dirs(&bin_dirs, "arm-none-eabi-objcopy.exe");
    let cxx_ok = gpp.as_deref().map(has_cxx_config_header).unwrap_or(false);
    let arm_gcc_version = if cxx_ok {
        gpp.as_deref()
            .and_then(|p| read_first_stdout_line(p, &["--version"]))
    } else if gpp.is_some() {
        Some("Incomplete extraction (missing bits/c++config.h) — Delete & Reinstall".to_string())
    } else {
        None
    };

    let py_dirs = pyocd_search_dirs(managed_root);
    let pyocd = find_exe_in_dirs(&py_dirs, "pyocd.exe");
    let pyocd_version = pyocd
        .as_deref()
        .and_then(|p| read_first_stdout_line(p, &["--version"]));
    let mcxa156_pack_installed = pyocd.as_deref().map(check_mcxa156_pack).unwrap_or(false);

    ArmToolchainStatus {
        arm_gcc_installed: gpp.is_some() && cxx_ok,
        arm_gcc_path: gpp.map(|p| p.to_string_lossy().into_owned()),
        arm_objcopy_path: objcopy.map(|p| p.to_string_lossy().into_owned()),
        arm_gcc_version,
        pyocd_installed: pyocd.is_some(),
        pyocd_path: pyocd.map(|p| p.to_string_lossy().into_owned()),
        pyocd_version,
        mcxa156_pack_installed,
        custom_arm_bin_dir: custom_bin_dir
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(str::to_string),
    }
}

fn is_valid_real_python(exe: &Path) -> bool {
    let lower = exe.to_string_lossy().to_ascii_lowercase();
    if lower.contains("gtkwave") || !exe.is_file() {
        return false;
    }
    Command::new(exe)
        .args(["-c", "import encodings, pip"])
        .env_remove("PYTHONHOME")
        .env_remove("PYTHONPATH")
        .env("PYTHONNOUSERSITE", "1")
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .status()
        .map(|s| s.success())
        .unwrap_or(false)
}

fn python_preference_rank(exe: &Path) -> u8 {
    let lower = exe.to_string_lossy().to_ascii_lowercase();
    if lower.contains("312") || lower.contains("3.12") {
        0
    } else if lower.contains("311") || lower.contains("3.11") {
        1
    } else if lower.contains("313") || lower.contains("3.13") {
        2
    } else if lower.contains("310") || lower.contains("3.10") {
        3
    } else if lower.contains("314") || lower.contains("3.14") {
        4
    } else if lower.contains("315") || lower.contains("3.15") {
        9 // pre-release Python 3.15 often lacks binary wheels for C extensions
    } else {
        5
    }
}

fn collect_valid_pythons() -> Vec<String> {
    let mut list: Vec<PathBuf> = Vec::new();
    let mut push_unique = |p: PathBuf| {
        if is_valid_real_python(&p) && !list.iter().any(|x| x == &p) {
            list.push(p);
        }
    };

    // 1. Check %LOCALAPPDATA%\Programs\Python\Python*\python.exe
    if let Ok(local_app) = env::var("LOCALAPPDATA") {
        let py_base = PathBuf::from(&local_app).join("Programs").join("Python");
        if let Ok(entries) = fs::read_dir(py_base) {
            for entry in entries.flatten() {
                push_unique(entry.path().join("python.exe"));
            }
        }
    }

    // 2. Check py -0p (Windows Python Launcher)
    if let Ok(out) = Command::new("py")
        .arg("-0p")
        .env_remove("PYTHONHOME")
        .env_remove("PYTHONPATH")
        .output()
    {
        if out.status.success() {
            for line in String::from_utf8_lossy(&out.stdout).lines() {
                if let Some(idx) = line.find(":\\") {
                    let start = idx.saturating_sub(1);
                    push_unique(PathBuf::from(line[start..].trim()));
                }
            }
        }
    }

    // 3. Check PATH (skipping gtkwave's minimal python.exe)
    if let Ok(path_var) = env::var("PATH") {
        for dir in env::split_paths(&path_var) {
            push_unique(dir.join("python.exe"));
        }
    }

    list.sort_by_key(|p| python_preference_rank(p));
    list.into_iter()
        .map(|p| p.to_string_lossy().into_owned())
        .collect()
}

fn find_python_exe() -> Option<String> {
    collect_valid_pythons().into_iter().next()
}

const DEFAULT_ARM_GNU_URL: &str =
    "https://developer.arm.com/-/media/Files/downloads/gnu/13.3.rel1/binrel/arm-gnu-toolchain-13.3.rel1-mingw-w64-i686-arm-none-eabi.zip";

/// Install ARM GNU Embedded Toolchain (`arm-none-eabi-g++`) and `pyocd` (`mcxa156` CMSIS pack),
/// emitting [`ToolchainProgress`] events matching the Yosys & GHDL installers.
pub async fn install_arm_toolchain<F, L>(
    managed_root: &Path,
    custom_source: Option<&str>,
    on_progress: F,
    mut on_log: L,
) -> Result<ArmToolchainStatus, ToolchainError>
where
    F: Fn(ToolchainProgress) + Send + Sync,
    L: FnMut(String),
{
    fs::create_dir_all(managed_root)?;

    let initial = check_arm_toolchain(managed_root, None);
    if !initial.arm_gcc_installed {
        let src_str = custom_source
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .unwrap_or(DEFAULT_ARM_GNU_URL);
        let arm_dest = managed_root.join("arm-gnu-toolchain");
        let zip_path = if src_str.starts_with("http://") || src_str.starts_with("https://") {
            let dl = managed_root.join("arm-gnu-toolchain.zip");
            let already_downloaded = fs::metadata(&dl)
                .map(|m| m.len() > 100 * 1024 * 1024)
                .unwrap_or(false);
            if already_downloaded {
                on_log(format!(
                    "[ARM] Reusing cached archive {}",
                    dl.display()
                ));
            } else {
                on_progress(ToolchainProgress {
                    stage: ToolchainStage::Downloading,
                    bytes_downloaded: 0,
                    total_bytes: None,
                    percent: 10.0,
                });
                on_log(format!("[ARM] Downloading ARM GNU Toolchain from {src_str}..."));
                if let Err(err) = download_binary_file(src_str, &dl, |p| {
                    on_progress(p);
                })
                .await
                {
                    // Fallback to built-in Windows PowerShell Invoke-WebRequest
                    on_log(format!(
                        "[ARM] Direct HTTP client failed ({err}); retrying via PowerShell Invoke-WebRequest..."
                    ));
                    let ps = Command::new("powershell")
                        .args([
                            "-NoProfile",
                            "-ExecutionPolicy",
                            "Bypass",
                            "-Command",
                            &format!(
                                "[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12; Invoke-WebRequest -Uri '{}' -OutFile '{}'",
                                src_str.replace('\'', "''"),
                                dl.display().to_string().replace('\'', "''")
                            ),
                        ])
                        .stdout(Stdio::piped())
                        .stderr(Stdio::piped())
                        .status()?;
                    if !ps.success() {
                        return Err(err);
                    }
                }
            }
            dl
        } else {
            PathBuf::from(src_str)
        };

        on_progress(ToolchainProgress {
            stage: ToolchainStage::Extracting,
            bytes_downloaded: 0,
            total_bytes: None,
            percent: 55.0,
        });
        on_log("[ARM] Extracting ARM GNU Embedded Toolchain (flattened via native tar.exe)...".to_string());
        if arm_dest.exists() {
            let _ = fs::remove_dir_all(&arm_dest);
        }
        fs::create_dir_all(&arm_dest)?;

        let zip_clone = zip_path.clone();
        let dest_clone = arm_dest.clone();
        let tar_ok = tokio::task::spawn_blocking(move || -> bool {
            Command::new("tar.exe")
                .args([
                    "-xf",
                    zip_clone.to_str().unwrap_or(""),
                    "-C",
                    dest_clone.to_str().unwrap_or(""),
                    "--strip-components=1",
                ])
                .stdout(Stdio::null())
                .stderr(Stdio::null())
                .status()
                .map(|s| s.success())
                .unwrap_or(false)
        })
        .await
        .unwrap_or(false);

        if !tar_ok || !arm_dest.join("bin").join("arm-none-eabi-g++.exe").is_file() {
            on_log("[ARM] Native tar.exe unavailable or incomplete; extracting via ZipArchive...".to_string());
            let _ = fs::remove_dir_all(&arm_dest);
            fs::create_dir_all(&arm_dest)?;
            let zip_clone2 = zip_path.clone();
            let dest_clone2 = arm_dest.clone();
            tokio::task::spawn_blocking(move || -> Result<(), ToolchainError> {
                let file = fs::File::open(&zip_clone2)
                    .map_err(|_| ToolchainError::ArchiveNotFound(zip_clone2.clone()))?;
                let mut archive = zip::ZipArchive::new(file)?;

                let mut top_prefix: Option<std::ffi::OsString> = None;
                for idx in 0..archive.len().min(64) {
                    if let Ok(entry) = archive.by_index(idx) {
                        if let Some(rel) = entry.enclosed_name() {
                            if let Some(std::path::Component::Normal(first)) = rel.components().next() {
                                if first.to_string_lossy().to_ascii_lowercase().starts_with("arm-gnu-toolchain") {
                                    top_prefix = Some(first.to_os_string());
                                    break;
                                }
                            }
                        }
                    }
                }

                let to_long_path = |p: &Path| -> PathBuf {
                    #[cfg(windows)]
                    {
                        let abs = if p.is_absolute() {
                            p.to_path_buf()
                        } else {
                            env::current_dir().map(|c| c.join(p)).unwrap_or_else(|_| p.to_path_buf())
                        };
                        let s = abs.to_string_lossy().replace('/', "\\");
                        if !s.starts_with(r"\\?\") {
                            return PathBuf::from(format!(r"\\?\{s}"));
                        }
                        PathBuf::from(s)
                    }
                    #[cfg(not(windows))]
                    {
                        p.to_path_buf()
                    }
                };

                for idx in 0..archive.len() {
                    let mut entry = archive.by_index(idx)?;
                    let Some(rel) = entry.enclosed_name().map(|p| p.to_path_buf()) else {
                        continue;
                    };
                    let stripped_rel = if let Some(ref pref) = top_prefix {
                        rel.strip_prefix(pref).unwrap_or(&rel).to_path_buf()
                    } else {
                        rel
                    };
                    if stripped_rel.as_os_str().is_empty() {
                        continue;
                    }
                    let out_path = to_long_path(&dest_clone2.join(stripped_rel));
                    if entry.is_dir() {
                        fs::create_dir_all(&out_path)?;
                    } else {
                        if let Some(parent) = out_path.parent() {
                            fs::create_dir_all(parent)?;
                        }
                        let out_file = fs::File::create(&out_path)?;
                        let mut writer = std::io::BufWriter::with_capacity(64 * 1024, out_file);
                        std::io::copy(&mut entry, &mut writer)?;
                    }
                }
                Ok(())
            })
            .await
            .map_err(|e| ToolchainError::JoinError(e.to_string()))??;
        }
    }

    on_progress(ToolchainProgress {
        stage: ToolchainStage::Verifying,
        bytes_downloaded: 0,
        total_bytes: None,
        percent: 70.0,
    });
    on_log("[pyOCD] Installing pyocd and mcxa156 CMSIS pack...".to_string());

    let pythons = collect_valid_pythons();
    if pythons.is_empty() {
        return Err(ToolchainError::CommandFailed(
            "No valid Python (with pip & encodings) found. Install Python 3.12 via PlatformIO section first.".to_string(),
        ));
    }

    let mut installed_ok = false;
    let mut last_err = None;
    for py_exe in &pythons {
        match install_pyocd_with_python(py_exe, managed_root, &mut on_log) {
            Ok(()) => {
                installed_ok = true;
                break;
            }
            Err(e) => {
                last_err = Some(e);
            }
        }
    }
    if !installed_ok {
        return Err(last_err.unwrap_or_else(|| {
            ToolchainError::CommandFailed("pip install pyocd failed.".to_string())
        }));
    }

    let final_status = check_arm_toolchain(managed_root, None);
    on_progress(ToolchainProgress {
        stage: ToolchainStage::Complete,
        bytes_downloaded: 0,
        total_bytes: None,
        percent: 100.0,
    });
    on_log(if final_status.arm_gcc_installed && final_status.pyocd_installed {
        "[ARM] ARM GNU Toolchain & pyOCD ready.".to_string()
    } else {
        "[ARM] ARM toolchain step finished; verify paths in Settings -> Toolchains.".to_string()
    });
    Ok(final_status)
}

fn install_pyocd_with_python<L: FnMut(String)>(
    py_exe: &str,
    managed_root: &Path,
    on_log: &mut L,
) -> Result<(), ToolchainError> {
    let pip_args = ["-m", "pip", "install", "-U", "pyocd"];
    on_log(format!("[pyOCD] Running `\"{py_exe}\" {}`", pip_args.join(" ")));
    let mut pip = Command::new(py_exe);
    pip.args(pip_args)
        .env_remove("PYTHONHOME")
        .env_remove("PYTHONPATH")
        .env("PYTHONNOUSERSITE", "1")
        .env("PYTHONUTF8", "1")
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    let mut child = pip.spawn()?;
    if let Some(stdout) = child.stdout.take() {
        for line in BufReader::new(stdout).lines().map_while(Result::ok) {
            on_log(format!("[pyOCD] {line}"));
        }
    }
    if let Some(stderr) = child.stderr.take() {
        for line in BufReader::new(stderr).lines().map_while(Result::ok) {
            on_log(format!("[pyOCD] {line}"));
        }
    }
    let status = child.wait()?;
    if !status.success() {
        return Err(ToolchainError::CommandFailed(format!(
            "pip install pyocd failed on `{py_exe}` (exit code {:?}). Check Tcl Console logs.",
            status.code()
        )));
    }

    let mid_status = check_arm_toolchain(managed_root, None);
    if let Some(pyocd_exe) = &mid_status.pyocd_path {
        on_log(format!("[pyOCD] Running `\"{pyocd_exe}\" pack install mcxa156`"));
        let mut pack = Command::new(pyocd_exe);
        pack.args(["pack", "install", "mcxa156"])
            .env_remove("PYTHONHOME")
            .env_remove("PYTHONPATH")
            .stdout(Stdio::piped())
            .stderr(Stdio::piped());
        if let Ok(mut pack_child) = pack.spawn() {
            if let Some(stdout) = pack_child.stdout.take() {
                for line in BufReader::new(stdout).lines().map_while(Result::ok) {
                    on_log(format!("[pyOCD] {line}"));
                }
            }
            if let Some(stderr) = pack_child.stderr.take() {
                for line in BufReader::new(stderr).lines().map_while(Result::ok) {
                    on_log(format!("[pyOCD] {line}"));
                }
            }
            let _ = pack_child.wait();
        }
    }
    Ok(())
}

/// One-click installer for `pyocd` and the `mcxa156` CMSIS pack.
pub async fn install_pyocd_only<F, L>(
    managed_root: &Path,
    on_progress: F,
    mut on_log: L,
) -> Result<ArmToolchainStatus, ToolchainError>
where
    F: Fn(ToolchainProgress) + Send + Sync,
    L: FnMut(String),
{
    on_progress(ToolchainProgress {
        stage: ToolchainStage::Verifying,
        bytes_downloaded: 0,
        total_bytes: None,
        percent: 30.0,
    });
    let pythons = collect_valid_pythons();
    if pythons.is_empty() {
        return Err(ToolchainError::CommandFailed(
            "No valid Python (with pip & encodings) found. Install Python 3.12 via PlatformIO section first.".to_string(),
        ));
    }
    let mut installed_ok = false;
    let mut last_err = None;
    for py_exe in &pythons {
        match install_pyocd_with_python(py_exe, managed_root, &mut on_log) {
            Ok(()) => {
                installed_ok = true;
                break;
            }
            Err(e) => {
                last_err = Some(e);
            }
        }
    }
    if !installed_ok {
        return Err(last_err.unwrap_or_else(|| {
            ToolchainError::CommandFailed("pip install pyocd failed.".to_string())
        }));
    }
    let status = check_arm_toolchain(managed_root, None);
    on_progress(ToolchainProgress {
        stage: ToolchainStage::Complete,
        bytes_downloaded: 0,
        total_bytes: None,
        percent: 100.0,
    });
    Ok(status)
}

/// Delete the managed ARM GNU Toolchain (`arm-gnu-toolchain` & `.zip`) under `managed_root`.
pub fn delete_arm_toolchain(managed_root: &Path) -> Result<(), ToolchainError> {
    let dir = managed_root.join("arm-gnu-toolchain");
    if dir.exists() {
        fs::remove_dir_all(&dir)?;
    }
    let zip = managed_root.join("arm-gnu-toolchain.zip");
    if zip.is_file() {
        let _ = fs::remove_file(&zip);
    }
    Ok(())
}

/// Uninstall `pyocd` via Python `pip uninstall -y pyocd`.
pub fn delete_pyocd<L: FnMut(String)>(
    managed_root: &Path,
    mut on_log: L,
) -> Result<ArmToolchainStatus, ToolchainError> {
    if let Some(py_exe) = find_python_exe() {
        on_log(format!("[pyOCD] Running `\"{py_exe}\" -m pip uninstall -y pyocd`"));
        let mut cmd = Command::new(&py_exe);
        cmd.args(["-m", "pip", "uninstall", "-y", "pyocd"])
            .env_remove("PYTHONHOME")
            .env_remove("PYTHONPATH")
            .stdout(Stdio::piped())
            .stderr(Stdio::piped());
        if let Ok(mut child) = cmd.spawn() {
            if let Some(stdout) = child.stdout.take() {
                for line in BufReader::new(stdout).lines().map_while(Result::ok) {
                    on_log(format!("[pyOCD] {line}"));
                }
            }
            let _ = child.wait();
        }
    }
    Ok(check_arm_toolchain(managed_root, None))
}

/// Delete the managed OSS CAD Suite (`oss-cad-suite`) under `managed_root`.
pub fn delete_yosys_toolchain(managed_root: &Path) -> Result<(), ToolchainError> {
    let dir = managed_root.join("oss-cad-suite");
    if dir.exists() {
        fs::remove_dir_all(&dir)?;
    }
    Ok(())
}

/// Delete the managed GHDL (`ghdl`) directory under `managed_root`.
pub fn delete_ghdl_toolchain(managed_root: &Path) -> Result<(), ToolchainError> {
    let dir = managed_root.join("ghdl");
    if dir.exists() {
        fs::remove_dir_all(&dir)?;
    }
    Ok(())
}
