use serde::{Deserialize, Serialize};
use std::env;
use std::fs;
use std::io::{BufRead, BufReader};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use thiserror::Error;

/// Supported microcontroller target boards for HIL builds.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
pub enum EspModel {
    #[default]
    Esp32S3DevKit,
    Esp32S2DevKit,
    FrdmMcxa156,
    Auto,
}

impl EspModel {
    /// Return the PlatformIO / target `board = ...` identifier for this board model.
    pub const fn pio_board(self) -> &'static str {
        match self {
            Self::Esp32S3DevKit | Self::Auto => "esp32-s3-devkitc-1",
            Self::Esp32S2DevKit => "esp32-s2-devkitm-1",
            Self::FrdmMcxa156 => "frdm_mcxa156",
        }
    }

    /// Return `true` if this model is the NXP FRDM-MCXA156 (`MCXA156VLL`) board.
    pub const fn is_frdm_mcxa156(self) -> bool {
        matches!(self, Self::FrdmMcxa156)
    }

    /// Parse a UI or CLI model identifier into [`EspModel`].
    pub fn from_id(raw: Option<&str>) -> Self {
        let Some(s) = raw.map(str::trim).filter(|s| !s.is_empty()) else {
            return Self::Esp32S3DevKit;
        };
        match s.to_ascii_lowercase().as_str() {
            "esp32-s2-devkitm-1" | "esp32s2" | "esp32-s2" | "esp32s2devkit" => {
                Self::Esp32S2DevKit
            }
            "frdm_mcxa156" | "frdm-mcxa156" | "mcxa156" | "mcxa156vll" | "nxp-frdm-mcxa156" => {
                Self::FrdmMcxa156
            }
            "auto" => Self::Auto,
            _ => Self::Esp32S3DevKit,
        }
    }

    /// Render a `platformio.ini` tailored to the selected [`EspModel`].
    pub fn render_platformio_ini(self) -> String {
        match self {
            Self::Esp32S2DevKit => concat!(
                "[env:esp32s2_devkit]\n",
                "platform = espressif32\n",
                "board = esp32-s2-devkitm-1\n",
                "framework = arduino\n",
                "build_flags =\n",
                "    -std=gnu++17\n",
                "    -DCXXRTL_INCLUDE_CAPI_IMPL\n",
                "    -DARDUINO_USB_MODE=0\n",
                "    -DARDUINO_USB_CDC_ON_BOOT=1\n",
                "    -Iinclude\n",
                "monitor_speed = 115200\n",
            )
            .to_string(),
            Self::FrdmMcxa156 => concat!(
                "[env:frdm_mcxa156]\n",
                "platform = zephyr\n",
                "board = frdm_mcxa156\n",
                "framework = zephyr\n",
                "upload_protocol = cmsis-dap\n",
                "build_flags =\n",
                "    -std=gnu++17\n",
                "    -DCXXRTL_INCLUDE_CAPI_IMPL\n",
                "    -Iinclude\n",
                "monitor_speed = 115200\n",
            )
            .to_string(),
            Self::Esp32S3DevKit | Self::Auto => concat!(
                "[env:esp32s3_n16r8]\n",
                "platform = espressif32\n",
                "board = esp32-s3-devkitc-1\n",
                "framework = arduino\n",
                "board_build.arduino.memory_type = qio_opi\n",
                "board_build.flash_size = 16MB\n",
                "build_flags =\n",
                "    -std=gnu++17\n",
                "    -DCXXRTL_INCLUDE_CAPI_IMPL\n",
                "    -DARDUINO_USB_MODE=1\n",
                "    -DARDUINO_USB_CDC_ON_BOOT=1\n",
                "    -DBOARD_HAS_PSRAM\n",
                "    -Iinclude\n",
                "monitor_speed = 115200\n",
            )
            .to_string(),
        }
    }
}

/// Supported ESP32-S3 build/flash CLI tools.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub enum FlashTool {
    PlatformIo(PathBuf),
    EspIdf,
}

/// Detection status for the PlatformIO CLI toolchain and pre-existing Python/PIO installs.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct PioStatus {
    pub installed: bool,
    pub path: Option<String>,
    pub version: Option<String>,
    pub is_isolated: bool,
    pub existing_system_pio: Option<String>,
    pub existing_user_pio_dir: bool,
    pub detected_pythons: Vec<String>,
}

#[derive(Debug, Error)]
pub enum FlashError {
    #[error(
        "No ESP32-S3 toolchain found (`pio` or `idf.py`). \
         Generated `design_cxxrtl.cpp` and `pin_map.h` were saved to `{build_dir}`. \
         Open Settings / Toolchain -> Install PlatformIO (pip) or install ESP-IDF to flash directly."
    )]
    ToolchainMissing { build_dir: String },

    #[error(
        "No NXP FRDM-MCXA156 toolchain/flasher found (`arm-none-eabi-g++` + `pyocd` / `LinkServer`, or `pio`). \
         Generated `design_cxxrtl.cpp` and `pin_map.h` were saved to `{build_dir}`. \
         Install ARM GNU Toolchain (`arm-none-eabi-g++`) and `pyocd` (or NXP LinkServer) to compile and flash via MCU-Link."
    )]
    FrdmToolchainMissing { build_dir: String },

    #[error("COM port is required to flash ESP32-S3 hardware")]
    MissingComPort,

    #[error("Python (`python` or `py`) was not found on PATH to install PlatformIO")]
    PythonMissing,

    #[error(
        "Python failed to initialize standard library encodings (`encodings` / `init_fs_encoding`). \
         Clear any stale `PYTHONHOME` or `PYTHONPATH` system environment variables or repair your Python installation."
    )]
    PythonEncodingError,

    #[error("failed to spawn `{tool}`: {source}")]
    SpawnFailed {
        tool: String,
        #[source]
        source: std::io::Error,
    },

    #[error("command failed with exit code {exit_code:?}")]
    CommandFailed { exit_code: Option<i32> },

    #[error("command `{tool}` failed (exit code {exit_code:?}): {detail}")]
    ToolFailed {
        tool: String,
        exit_code: Option<i32>,
        detail: String,
    },
}

/// Return the app-managed toolchains root (`%LOCALAPPDATA%\OpenFPGA-ESP\toolchains`).
pub fn managed_toolchains_root() -> PathBuf {
    if let Ok(local_app) = env::var("LOCALAPPDATA") {
        PathBuf::from(local_app)
            .join("OpenFPGA-ESP")
            .join("toolchains")
    } else {
        env::temp_dir().join("OpenFPGA-ESP").join("toolchains")
    }
}

/// Return the isolated `PLATFORMIO_CORE_DIR` (`%LOCALAPPDATA%\OpenFPGA-ESP\toolchains\platformio`).
pub fn isolated_pio_core_dir() -> PathBuf {
    managed_toolchains_root().join("platformio")
}

/// Apply strict Python/PlatformIO environment isolation to `cmd`:
/// - Removes `PYTHONHOME` and `PYTHONPATH`
/// - Sets `PYTHONNOUSERSITE=1` and `PYTHONUTF8=1`
/// - Optionally sets `PLATFORMIO_CORE_DIR` to the app-managed isolated directory
pub fn apply_isolated_python_env(cmd: &mut Command, use_isolated_pio_core: bool) {
    cmd.env_remove("PYTHONHOME")
        .env_remove("PYTHONPATH")
        .env("PYTHONNOUSERSITE", "1")
        .env("PYTHONUTF8", "1");
    if use_isolated_pio_core {
        cmd.env("PLATFORMIO_CORE_DIR", isolated_pio_core_dir());
    }
}

fn is_gtkwave_python(path: &Path) -> bool {
    path.to_string_lossy()
        .to_ascii_lowercase()
        .contains("gtkwave")
}

fn is_app_managed_path(path: &Path) -> bool {
    let root = managed_toolchains_root()
        .to_string_lossy()
        .to_ascii_lowercase();
    path.to_string_lossy()
        .to_ascii_lowercase()
        .starts_with(&root)
}

fn command_exists(exe: &str) -> bool {
    let mut cmd = Command::new(exe);
    cmd.arg("--version")
        .stdout(Stdio::null())
        .stderr(Stdio::null());
    apply_isolated_python_env(&mut cmd, false);
    cmd.status().map(|s| s.success()).unwrap_or(false)
}

/// Detect real Python installations via `py -0p` and `PATH`, skipping any
/// bundled `gtkwave\bin\python.exe`.
pub fn detect_real_pythons() -> Vec<String> {
    let mut found: Vec<String> = Vec::new();
    let mut push_if_real = |p: PathBuf| {
        if p.is_file() && !is_gtkwave_python(&p) {
            let s = p.to_string_lossy().into_owned();
            if !found.iter().any(|x| x.eq_ignore_ascii_case(&s)) {
                found.push(s);
            }
        }
    };

    let mut py_cmd = Command::new("py");
    py_cmd.arg("-0p");
    apply_isolated_python_env(&mut py_cmd, false);
    if let Ok(out) = py_cmd.output() {
        if out.status.success() {
            let text = String::from_utf8_lossy(&out.stdout);
            for line in text.lines() {
                if let Some(idx) = line.to_ascii_lowercase().find("c:\\").or_else(|| {
                    line.to_ascii_lowercase().find("d:\\").or_else(|| line.find(":\\"))
                }) {
                    let candidate = PathBuf::from(line[idx..].trim());
                    push_if_real(candidate);
                }
            }
        }
    }

    if let Ok(path_var) = env::var("PATH") {
        for dir in env::split_paths(&path_var) {
            let candidate = dir.join("python.exe");
            push_if_real(candidate);
        }
    }

    found
}

fn search_python_scripts_for_pio(base_dir: &Path) -> Option<PathBuf> {
    let Ok(entries) = fs::read_dir(base_dir) else {
        return None;
    };
    for entry in entries.flatten() {
        let name = entry.file_name();
        let name_str = name.to_string_lossy();
        if name_str.starts_with("Python") {
            let candidate = entry.path().join("Scripts").join("pio.exe");
            if candidate.is_file() {
                return Some(candidate);
            }
        }
    }
    None
}

/// Search for a pre-existing system/user `pio.exe` outside the app-managed directory:
/// 1. `PATH`
/// 2. `%USERPROFILE%\.platformio\penv\Scripts\pio.exe`
/// 3. `%LOCALAPPDATA%\Programs\Python\Python*\Scripts\pio.exe` and `%APPDATA%\Python\Python*\Scripts\pio.exe`
pub fn resolve_system_pio_executable() -> Option<PathBuf> {
    if let Ok(path_var) = env::var("PATH") {
        for dir in env::split_paths(&path_var) {
            for bin in ["pio.exe", "pio"] {
                let candidate = dir.join(bin);
                if candidate.is_file() && !is_app_managed_path(&candidate) {
                    return Some(candidate);
                }
            }
        }
    }

    if let Ok(userprofile) = env::var("USERPROFILE") {
        let penv = PathBuf::from(userprofile)
            .join(".platformio")
            .join("penv")
            .join("Scripts")
            .join("pio.exe");
        if penv.is_file() {
            return Some(penv);
        }
    }

    if let Ok(local_app) = env::var("LOCALAPPDATA") {
        let py_root = PathBuf::from(local_app).join("Programs").join("Python");
        if let Some(found) = search_python_scripts_for_pio(&py_root) {
            return Some(found);
        }
    }

    if let Ok(appdata) = env::var("APPDATA") {
        let py_root = PathBuf::from(appdata).join("Python");
        if let Some(found) = search_python_scripts_for_pio(&py_root) {
            return Some(found);
        }
    }

    None
}

/// Search for `pio.exe` in the app-managed isolated toolchain directory first,
/// then fall back to [`resolve_system_pio_executable`].
pub fn resolve_pio_executable() -> Option<PathBuf> {
    let managed_root = managed_toolchains_root();
    if let Ok(entries) = fs::read_dir(&managed_root) {
        for entry in entries.flatten() {
            if entry.file_name().to_string_lossy().starts_with("python") {
                let candidate = entry.path().join("Scripts").join("pio.exe");
                if candidate.is_file() {
                    return Some(candidate);
                }
            }
        }
    }

    let isolated_penv = isolated_pio_core_dir()
        .join("penv")
        .join("Scripts")
        .join("pio.exe");
    if isolated_penv.is_file() {
        return Some(isolated_penv);
    }

    resolve_system_pio_executable()
}

fn query_pio_version(pio_path: &Path, isolated: bool) -> Option<String> {
    let mut cmd = Command::new(pio_path);
    cmd.arg("--version");
    apply_isolated_python_env(&mut cmd, isolated);
    cmd.output()
        .ok()
        .filter(|o| o.status.success())
        .map(|o| String::from_utf8_lossy(&o.stdout).trim().to_string())
        .filter(|s| !s.is_empty())
}

/// Check PlatformIO CLI status, pre-existing system PIO / `~/.platformio`, and real Python installs.
pub fn check_pio_toolchain() -> PioStatus {
    let existing_system_pio = resolve_system_pio_executable()
        .map(|p| p.to_string_lossy().into_owned());
    let existing_user_pio_dir = env::var("USERPROFILE")
        .map(|u| PathBuf::from(u).join(".platformio").is_dir())
        .unwrap_or(false);
    let detected_pythons = detect_real_pythons();

    let Some(pio_path) = resolve_pio_executable() else {
        return PioStatus {
            installed: false,
            path: None,
            version: None,
            is_isolated: false,
            existing_system_pio,
            existing_user_pio_dir,
            detected_pythons,
        };
    };

    let is_isolated = is_app_managed_path(&pio_path);
    let version = query_pio_version(&pio_path, is_isolated);

    PioStatus {
        installed: true,
        path: Some(pio_path.to_string_lossy().into_owned()),
        version,
        is_isolated,
        existing_system_pio,
        existing_user_pio_dir,
        detected_pythons,
    }
}

/// Add `dirs` to both the current process `PATH` and the Windows User `PATH`.
pub fn add_dirs_to_user_path(dirs: &[&Path]) {
    let mut current_paths: Vec<PathBuf> = env::var_os("PATH")
        .map(|p| env::split_paths(&p).collect())
        .unwrap_or_default();

    for d in dirs {
        if !current_paths.iter().any(|p| p == d) {
            current_paths.insert(0, d.to_path_buf());
        }
    }
    if let Ok(joined) = env::join_paths(&current_paths) {
        env::set_var("PATH", joined);
    }

    #[cfg(windows)]
    {
        let dir_strs: Vec<String> = dirs
            .iter()
            .map(|d| d.to_string_lossy().replace('\'', "''"))
            .collect();
        let script = format!(
            "$userPath = [Environment]::GetEnvironmentVariable('Path', 'User'); \
             $parts = if ($userPath) {{ $userPath -split ';' | Where-Object {{ $_ -ne '' }} }} else {{ @() }}; \
             $toAdd = @({}); \
             foreach ($d in $toAdd) {{ if ($parts -notcontains $d) {{ $parts = @($d) + $parts }} }}; \
             [Environment]::SetEnvironmentVariable('Path', ($parts -join ';'), 'User')",
            dir_strs
                .iter()
                .map(|s| format!("'{s}'"))
                .collect::<Vec<_>>()
                .join(", ")
        );
        let _ = Command::new("powershell")
            .args(["-NoProfile", "-Command", &script])
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .status();
    }
}

/// Run the official Windows Python installer silently into `target_dir`, add
/// `target_dir` and `target_dir/Scripts` to User `PATH`, and return `python.exe`.
pub fn install_python_from_installer<F>(
    installer_exe: &Path,
    target_dir: &Path,
    mut on_log: F,
) -> Result<PathBuf, FlashError>
where
    F: FnMut(String),
{
    let python_exe = target_dir.join("python.exe");
    if !python_exe.is_file() {
        fs::create_dir_all(target_dir).map_err(|source| FlashError::SpawnFailed {
            tool: installer_exe.display().to_string(),
            source,
        })?;
        on_log(format!(
            "Installing Python silently to {}...",
            target_dir.display()
        ));
        let target_arg = format!("TargetDir={}", target_dir.display());
        let mut cmd = Command::new(installer_exe);
        cmd.args([
            "/quiet",
            "InstallAllUsers=0",
            "PrependPath=1",
            "Include_pip=1",
            "Include_test=0",
            &target_arg,
        ]);
        apply_isolated_python_env(&mut cmd, true);
        let status = cmd.status().map_err(|source| FlashError::SpawnFailed {
            tool: installer_exe.display().to_string(),
            source,
        })?;

        if !status.success() {
            return Err(FlashError::CommandFailed {
                exit_code: status.code(),
            });
        }
    }

    let scripts_dir = target_dir.join("Scripts");
    add_dirs_to_user_path(&[target_dir, &scripts_dir]);
    on_log(format!(
        "Added {} and {} to User PATH.",
        target_dir.display(),
        scripts_dir.display()
    ));

    Ok(python_exe)
}

/// Install or upgrade PlatformIO CLI using a specific `python.exe` path
/// inside the isolated `PLATFORMIO_CORE_DIR` environment.
pub fn install_pio_with_python_exe<F>(
    python_exe: &Path,
    mut on_log: F,
) -> Result<PioStatus, FlashError>
where
    F: FnMut(String),
{
    on_log(format!(
        "Running `{} -m pip install -U platformio` (isolated)...",
        python_exe.display()
    ));
    let mut cmd = Command::new(python_exe);
    cmd.args(["-m", "pip", "install", "-U", "platformio"])
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    apply_isolated_python_env(&mut cmd, true);

    let mut child = cmd.spawn().map_err(|source| FlashError::SpawnFailed {
        tool: python_exe.display().to_string(),
        source,
    })?;

    let mut saw_encoding_err = false;
    if let Some(stdout) = child.stdout.take() {
        for line in BufReader::new(stdout).lines().map_while(Result::ok) {
            if line.contains("No module named 'encodings'") || line.contains("init_fs_encoding") {
                saw_encoding_err = true;
            }
            on_log(line);
        }
    }
    if let Some(stderr) = child.stderr.take() {
        for line in BufReader::new(stderr).lines().map_while(Result::ok) {
            if line.contains("No module named 'encodings'") || line.contains("init_fs_encoding") {
                saw_encoding_err = true;
            }
            on_log(line);
        }
    }

    let status = child.wait().map_err(|source| FlashError::SpawnFailed {
        tool: python_exe.display().to_string(),
        source,
    })?;
    if !status.success() {
        if saw_encoding_err {
            return Err(FlashError::PythonEncodingError);
        }
        return Err(FlashError::CommandFailed {
            exit_code: status.code(),
        });
    }

    Ok(check_pio_toolchain())
}

/// Install or upgrade PlatformIO CLI via detected real Python (`py -3`, `py`, or `python`).
pub fn install_pio_toolchain<F>(mut on_log: F) -> Result<PioStatus, FlashError>
where
    F: FnMut(String),
{
    let candidates: &[(&str, &[&str])] = &[
        ("python", &["-m", "pip", "install", "-U", "platformio"]),
        ("py", &["-3", "-m", "pip", "install", "-U", "platformio"]),
        ("py", &["-m", "pip", "install", "-U", "platformio"]),
    ];

    let mut spawned_any = false;

    for (exe, args) in candidates {
        let mut cmd = Command::new(exe);
        cmd.args(*args)
            .stdout(Stdio::piped())
            .stderr(Stdio::piped());
        apply_isolated_python_env(&mut cmd, false);

        let mut child = match cmd.spawn() {
            Ok(c) => {
                spawned_any = true;
                on_log(format!("Running `{exe} {}`...", args.join(" ")));
                c
            }
            Err(_) => continue,
        };

        let mut saw_encoding_err = false;

        if let Some(stdout) = child.stdout.take() {
            for line in BufReader::new(stdout).lines().map_while(Result::ok) {
                if line.contains("No module named 'encodings'")
                    || line.contains("init_fs_encoding")
                {
                    saw_encoding_err = true;
                }
                on_log(line);
            }
        }
        if let Some(stderr) = child.stderr.take() {
            for line in BufReader::new(stderr).lines().map_while(Result::ok) {
                if line.contains("No module named 'encodings'")
                    || line.contains("init_fs_encoding")
                {
                    saw_encoding_err = true;
                }
                on_log(line);
            }
        }

        let status = child.wait().map_err(|source| FlashError::SpawnFailed {
            tool: exe.to_string(),
            source,
        })?;

        if status.success() {
            return Ok(check_pio_toolchain());
        }

        if saw_encoding_err {
            on_log(
                "Hint: Clear stale PYTHONHOME / PYTHONPATH environment variables or use the isolated Python + PIO installer."
                    .to_string(),
            );
            return Err(FlashError::PythonEncodingError);
        }

        if *exe == "py" && args.first() == Some(&"-m") {
            return Err(FlashError::CommandFailed {
                exit_code: status.code(),
            });
        }
    }

    if !spawned_any {
        return Err(FlashError::PythonMissing);
    }

    Err(FlashError::CommandFailed { exit_code: None })
}

/// Detect whether PlatformIO (`pio`) or ESP-IDF (`idf.py`) is available.
pub fn detect_flash_tool() -> Option<FlashTool> {
    if let Some(pio_path) = resolve_pio_executable() {
        Some(FlashTool::PlatformIo(pio_path))
    } else if command_exists("idf.py") {
        Some(FlashTool::EspIdf)
    } else {
        None
    }
}

/// Build and flash an ESP32-S3 firmware directory to `com_port`, streaming
/// live stdout/stderr lines into `on_log`.
pub fn run_esp32_flash<F>(
    firmware_dir: &Path,
    build_artifacts_dir: &Path,
    com_port: &str,
    mut on_log: F,
) -> Result<(), FlashError>
where
    F: FnMut(String),
{
    let port = com_port.trim();
    if port.is_empty() {
        return Err(FlashError::MissingComPort);
    }

    let tool = detect_flash_tool().ok_or_else(|| FlashError::ToolchainMissing {
        build_dir: build_artifacts_dir.display().to_string(),
    })?;

    let (exe_path, args, is_isolated): (PathBuf, Vec<&str>, bool) = match &tool {
        FlashTool::PlatformIo(path) => (
            path.clone(),
            vec!["run", "-t", "upload", "--upload-port", port],
            is_app_managed_path(path),
        ),
        FlashTool::EspIdf => (PathBuf::from("idf.py"), vec!["-p", port, "flash"], false),
    };

    on_log(format!(
        "Running `{} {}` in {}",
        exe_path.display(),
        args.join(" "),
        firmware_dir.display()
    ));

    let mut cmd = Command::new(&exe_path);
    cmd.current_dir(firmware_dir)
        .args(&args)
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    apply_isolated_python_env(&mut cmd, is_isolated);

    let mut child = cmd.spawn().map_err(|source| FlashError::SpawnFailed {
        tool: exe_path.display().to_string(),
        source,
    })?;

    if let Some(stdout) = child.stdout.take() {
        for line in BufReader::new(stdout).lines().map_while(Result::ok) {
            on_log(line);
        }
    }
    if let Some(stderr) = child.stderr.take() {
        for line in BufReader::new(stderr).lines().map_while(Result::ok) {
            on_log(line);
        }
    }

    let status = child.wait().map_err(|source| FlashError::SpawnFailed {
        tool: exe_path.display().to_string(),
        source,
    })?;

    if !status.success() {
        return Err(FlashError::CommandFailed {
            exit_code: status.code(),
        });
    }

    Ok(())
}

/// Supported NXP FRDM-MCXA156 build & MCU-Link flasher toolchains.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub enum FrdmFlashTool {
    ArmGccAndPyOcd,
    ArmGccAndLinkServer,
    PlatformIo(PathBuf),
}

/// Detect an available FRDM-MCXA156 build & MCU-Link flasher toolchain
/// (`arm-none-eabi-g++` + `pyocd` or `LinkServer`, bypassing PlatformIO).
pub fn detect_frdm_flash_tool() -> Option<FrdmFlashTool> {
    if command_exists("arm-none-eabi-g++") {
        if command_exists("pyocd") {
            return Some(FrdmFlashTool::ArmGccAndPyOcd);
        }
        if command_exists("LinkServer") {
            return Some(FrdmFlashTool::ArmGccAndLinkServer);
        }
    }
    None
}

/// Build and flash an NXP FRDM-MCXA156 firmware directory over MCU-Link (CMSIS-DAP),
/// streaming stdout/stderr lines into `on_log`.
pub fn run_frdm_mcxa156_flash<F>(
    firmware_dir: &Path,
    build_artifacts_dir: &Path,
    on_log: F,
) -> Result<(), FlashError>
where
    F: FnMut(String),
{
    run_frdm_mcxa156_flash_with_paths(firmware_dir, build_artifacts_dir, None, None, None, on_log)
}

/// Build and flash an NXP FRDM-MCXA156 firmware directory over MCU-Link (CMSIS-DAP)
/// using optional pre-resolved `arm-none-eabi-g++`, `pyocd`, and CXXRTL runtime include paths.
pub fn run_frdm_mcxa156_flash_with_paths<F>(
    firmware_dir: &Path,
    build_artifacts_dir: &Path,
    arm_gpp_override: Option<&Path>,
    pyocd_override: Option<&Path>,
    cxxrtl_include_dir: Option<&Path>,
    mut on_log: F,
) -> Result<(), FlashError>
where
    F: FnMut(String),
{
    let arm_gpp_exe: PathBuf = if let Some(p) = arm_gpp_override.filter(|p| p.is_file()) {
        p.to_path_buf()
    } else if command_exists("arm-none-eabi-g++") {
        PathBuf::from("arm-none-eabi-g++")
    } else {
        return Err(FlashError::FrdmToolchainMissing {
            build_dir: build_artifacts_dir.display().to_string(),
        });
    };

    let (flash_exe, is_pyocd): (PathBuf, bool) = if let Some(p) = pyocd_override.filter(|p| p.is_file()) {
        (p.to_path_buf(), true)
    } else if command_exists("pyocd") {
        (PathBuf::from("pyocd"), true)
    } else if command_exists("LinkServer") {
        (PathBuf::from("LinkServer"), false)
    } else {
        return Err(FlashError::FrdmToolchainMissing {
            build_dir: build_artifacts_dir.display().to_string(),
        });
    };

    let clean_abs = |p: &Path| -> PathBuf {
        let abs = fs::canonicalize(p).unwrap_or_else(|_| p.to_path_buf());
        let s = abs.to_string_lossy();
        if let Some(stripped) = s.strip_prefix(r"\\?\") {
            PathBuf::from(stripped)
        } else {
            abs
        }
    };
    let abs_fw_dir = clean_abs(firmware_dir);
    let abs_build_dir = clean_abs(build_artifacts_dir);

    let elf_path = abs_build_dir.join("frdm_mcxa156_hil.elf");
    let src_main = abs_fw_dir.join("src").join("main.cpp");
    let inc_dir = abs_fw_dir.join("include");
    let ld_script = abs_fw_dir.join("mcxa156.ld");

    let cxxrtl_cpp = inc_dir.join("design_cxxrtl.cpp");
    let pin_map_h = inc_dir.join("pin_map.h");
    if !cxxrtl_cpp.is_file() || !pin_map_h.is_file() {
        return Err(FlashError::ToolFailed {
            tool: "frdm-codegen".to_string(),
            exit_code: None,
            detail: "Missing generated design_cxxrtl.cpp or pin_map.h in firmware include/".to_string(),
        });
    }
    if let Ok(pin_map_txt) = fs::read_to_string(&pin_map_h) {
        if pin_map_txt.contains("#define OPENFPGA_BINDING_COUNT 0") {
            return Err(FlashError::ToolFailed {
                tool: "frdm-xdc".to_string(),
                exit_code: None,
                detail: "OPENFPGA_BINDING_COUNT is 0 — uncomment at least one pin in your .xdc before flashing.".to_string(),
            });
        }
        if let Ok(cpp_txt) = fs::read_to_string(&cxxrtl_cpp) {
            let defined = pin_map_txt
                .lines()
                .find_map(|l| l.trim().strip_prefix("#define OPENFPGA_CXXRTL_CLASS ").map(|s| s.trim().to_string()));
            let actual = cpp_txt.lines().find_map(|l| {
                let t = l.trim();
                let rest = t.strip_prefix("struct ")?;
                let id: String = rest.chars().take_while(|c| c.is_ascii_alphanumeric() || *c == '_').collect();
                if id.starts_with("p_") && (rest.contains(": public module") || rest.contains('{')) {
                    Some(id)
                } else {
                    None
                }
            });
            if let (Some(def_cls), Some(act_cls)) = (defined, actual) {
                if def_cls != act_cls {
                    return Err(FlashError::ToolFailed {
                        tool: "frdm-cxxrtl".to_string(),
                        exit_code: None,
                        detail: format!("CXXRTL class mismatch: pin_map.h has `{def_cls}` but design_cxxrtl.cpp declares `{act_cls}`"),
                    });
                }
            }
        }
    }

    let mut gcc_args: Vec<String> = vec![
        "-mcpu=cortex-m33".to_string(),
        "-mthumb".to_string(),
        "-mfpu=fpv5-sp-d16".to_string(),
        "-mfloat-abi=hard".to_string(),
        "-std=c++17".to_string(),
        "-O2".to_string(),
        "-ffunction-sections".to_string(),
        "-fdata-sections".to_string(),
        "--specs=nano.specs".to_string(),
        "--specs=nosys.specs".to_string(),
        "-Wl,--gc-sections".to_string(),
        "-DCXXRTL_INCLUDE_CAPI_IMPL".to_string(),
        "-DFRDM_MCXA156_TARGET=1".to_string(),
        format!("-I{}", inc_dir.display()),
    ];
    if let Some(cxx_inc) = cxxrtl_include_dir.filter(|p| p.is_dir()) {
        gcc_args.push(format!("-I{}", cxx_inc.display()));
    }
    if ld_script.is_file() {
        gcc_args.push(format!("-T{}", ld_script.display()));
    }
    gcc_args.push(src_main.to_string_lossy().into_owned());
    gcc_args.push("-o".to_string());
    gcc_args.push(elf_path.to_string_lossy().into_owned());

    on_log(format!(
        "Running `\"{}\" {}`",
        arm_gpp_exe.display(),
        gcc_args.join(" ")
    ));
    let mut gcc = Command::new(&arm_gpp_exe);
    gcc.current_dir(&abs_fw_dir)
        .args(&gcc_args)
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    let mut gcc_child = gcc.spawn().map_err(|source| FlashError::SpawnFailed {
        tool: arm_gpp_exe.display().to_string(),
        source,
    })?;
    let mut err_tail: Vec<String> = Vec::new();
    if let Some(stdout) = gcc_child.stdout.take() {
        for line in BufReader::new(stdout).lines().map_while(Result::ok) {
            on_log(line);
        }
    }
    if let Some(stderr) = gcc_child.stderr.take() {
        for line in BufReader::new(stderr).lines().map_while(Result::ok) {
            on_log(line.clone());
            if err_tail.len() < 8 {
                err_tail.push(line);
            }
        }
    }
    let gcc_status = gcc_child.wait().map_err(|source| FlashError::SpawnFailed {
        tool: arm_gpp_exe.display().to_string(),
        source,
    })?;
    if !gcc_status.success() {
        return Err(FlashError::ToolFailed {
            tool: "arm-none-eabi-g++".to_string(),
            exit_code: gcc_status.code(),
            detail: if err_tail.is_empty() {
                "see Log tab for compiler output".to_string()
            } else {
                err_tail.join(" | ")
            },
        });
    }

    let flash_args: Vec<&str> = if is_pyocd {
        vec![
            "flash",
            "-t",
            "mcxa156",
            "--erase",
            "sector",
            elf_path.to_str().unwrap_or("frdm_mcxa156_hil.elf"),
        ]
    } else {
        vec![
            "flash",
            "MCXA156:FRDM-MCXA156",
            "load",
            elf_path.to_str().unwrap_or("frdm_mcxa156_hil.elf"),
        ]
    };
    on_log(format!(
        "Running `\"{}\" {}`",
        flash_exe.display(),
        flash_args.join(" ")
    ));
    let mut flash_cmd = Command::new(&flash_exe);
    flash_cmd
        .args(&flash_args)
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    let mut flash_child = flash_cmd.spawn().map_err(|source| FlashError::SpawnFailed {
        tool: flash_exe.display().to_string(),
        source,
    })?;
    if let Some(stdout) = flash_child.stdout.take() {
        for line in BufReader::new(stdout).lines().map_while(Result::ok) {
            on_log(line);
        }
    }
    if let Some(stderr) = flash_child.stderr.take() {
        for line in BufReader::new(stderr).lines().map_while(Result::ok) {
            on_log(line);
        }
    }
    let flash_status = flash_child.wait().map_err(|source| FlashError::SpawnFailed {
        tool: flash_exe.display().to_string(),
        source,
    })?;
    if !flash_status.success() {
        return Err(FlashError::CommandFailed {
            exit_code: flash_status.code(),
        });
    }

    if is_pyocd {
        let reset_args = ["reset", "-t", "mcxa156"];
        on_log(format!(
            "Running `\"{}\" {}`",
            flash_exe.display(),
            reset_args.join(" ")
        ));
        let mut reset_cmd = Command::new(&flash_exe);
        reset_cmd
            .args(reset_args)
            .stdout(Stdio::piped())
            .stderr(Stdio::piped());
        let mut reset_child = reset_cmd.spawn().map_err(|source| FlashError::SpawnFailed {
            tool: flash_exe.display().to_string(),
            source,
        })?;
        if let Some(stdout) = reset_child.stdout.take() {
            for line in BufReader::new(stdout).lines().map_while(Result::ok) {
                on_log(line);
            }
        }
        if let Some(stderr) = reset_child.stderr.take() {
            for line in BufReader::new(stderr).lines().map_while(Result::ok) {
                on_log(line);
            }
        }
        let reset_status = reset_child.wait().map_err(|source| FlashError::SpawnFailed {
            tool: flash_exe.display().to_string(),
            source,
        })?;
        if !reset_status.success() {
            return Err(FlashError::CommandFailed {
                exit_code: reset_status.code(),
            });
        }
        on_log("[FLASH VERIFIED] MCXA156 running".to_string());
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn esp_model_mapping_and_platformio_ini_generation() {
        assert_eq!(EspModel::Esp32S3DevKit.pio_board(), "esp32-s3-devkitc-1");
        assert_eq!(EspModel::Esp32S2DevKit.pio_board(), "esp32-s2-devkitm-1");
        assert_eq!(EspModel::FrdmMcxa156.pio_board(), "frdm_mcxa156");
        assert!(EspModel::FrdmMcxa156.is_frdm_mcxa156());
        assert_eq!(
            EspModel::from_id(Some("esp32-s2-devkitm-1")),
            EspModel::Esp32S2DevKit
        );
        assert_eq!(
            EspModel::from_id(Some("frdm_mcxa156")),
            EspModel::FrdmMcxa156
        );
        assert_eq!(
            EspModel::from_id(Some("esp32-s3-devkitc-1")),
            Esp32S3DevKitOrDefault()
        );

        let s2_ini = EspModel::Esp32S2DevKit.render_platformio_ini();
        assert!(s2_ini.contains("board = esp32-s2-devkitm-1"));
        assert!(!s2_ini.contains("BOARD_HAS_PSRAM"));
        assert!(s2_ini.contains("build_flags =\n    -std=gnu++17\n"));
        assert!(s2_ini.contains("\n    -DCXXRTL_INCLUDE_CAPI_IMPL\n"));
        assert!(s2_ini.contains("\n    -Iinclude\n"));

        let s3_ini = EspModel::Esp32S3DevKit.render_platformio_ini();
        assert!(s3_ini.contains("board = esp32-s3-devkitc-1"));
        assert!(s3_ini.contains("BOARD_HAS_PSRAM"));
        assert!(s3_ini.contains("build_flags =\n    -std=gnu++17\n"));
        assert!(s3_ini.contains("\n    -DCXXRTL_INCLUDE_CAPI_IMPL\n"));
        assert!(s3_ini.contains("\n    -Iinclude\n"));

        let frdm_ini = EspModel::FrdmMcxa156.render_platformio_ini();
        assert!(frdm_ini.contains("board = frdm_mcxa156"));
        assert!(frdm_ini.contains("upload_protocol = cmsis-dap"));
    }

    #[allow(non_snake_case)]
    fn Esp32S3DevKitOrDefault() -> EspModel {
        EspModel::Esp32S3DevKit
    }
}
