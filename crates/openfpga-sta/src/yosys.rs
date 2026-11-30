use serde::{Deserialize, Serialize};
use std::env;
use std::path::{Path, PathBuf};
use std::process::Command;
use thiserror::Error;

/// Configuration for locating and invoking `yosys.exe` from `oss-cad-suite`.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct YosysConfig {
    /// Optional explicit path to `yosys.exe` (takes precedence over env/PATH).
    pub yosys_path: Option<PathBuf>,
    /// Extra CLI arguments passed to `yosys`.
    pub extra_args: Vec<String>,
}

/// Supported HDL input languages for Yosys synthesis.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum HdlLanguage {
    SystemVerilog,
    Verilog,
    Vhdl,
}

impl HdlLanguage {
    /// Infer HDL language from a source file extension.
    pub fn from_path(path: &Path) -> Option<Self> {
        let ext = path.extension()?.to_str()?.to_ascii_lowercase();
        match ext.as_str() {
            "sv" => Some(Self::SystemVerilog),
            "v" => Some(Self::Verilog),
            "vhd" | "vhdl" => Some(Self::Vhdl),
            _ => None,
        }
    }
}

/// Output captured from a successful Yosys synthesis run.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct YosysOutput {
    pub json_path: PathBuf,
    pub stdout: String,
    pub stderr: String,
}

/// Errors returned by [`YosysRunner`].
#[derive(Debug, Error)]
pub enum YosysError {
    #[error("could not locate yosys executable (checked config, OSS_CAD_SUITE_PATH, and PATH)")]
    NotFound,

    #[error("configured yosys executable does not exist at `{0}`")]
    InvalidConfiguredPath(PathBuf),

    #[error("no HDL source files were provided")]
    NoSources,

    #[error("unsupported HDL file extension for `{0}`")]
    UnsupportedExtension(PathBuf),

    #[error("mixing VHDL and Verilog/SystemVerilog in a single Yosys invocation is not supported")]
    MixedLanguages,

    #[error("failed to spawn `{executable}`: {source}")]
    SpawnFailed {
        executable: PathBuf,
        #[source]
        source: std::io::Error,
    },

    #[error("yosys synthesis failed with exit code {exit_code:?}\nstderr:\n{stderr}")]
    SynthesisFailed {
        exit_code: Option<i32>,
        stdout: String,
        stderr: String,
    },
}

/// Native Windows `oss-cad-suite` Yosys runner targeting Xilinx 7-series (`xc7`).
#[derive(Debug, Clone, Default)]
pub struct YosysRunner {
    config: YosysConfig,
}

impl YosysRunner {
    /// Create a new [`YosysRunner`] with the given configuration.
    pub fn new(config: YosysConfig) -> Self {
        Self { config }
    }

    /// Locate `yosys.exe` (or `yosys`) using:
    /// 1. Explicit `config.yosys_path`
    /// 2. `OSS_CAD_SUITE_PATH` environment variable
    /// 3. System `PATH`
    pub fn locate_yosys(&self) -> Result<PathBuf, YosysError> {
        if let Some(explicit) = &self.config.yosys_path {
            if explicit.is_file() {
                return Ok(explicit.clone());
            }
            return Err(YosysError::InvalidConfiguredPath(explicit.clone()));
        }

        if let Ok(oss_root) = env::var("OSS_CAD_SUITE_PATH") {
            let root = PathBuf::from(oss_root);
            for candidate in [
                root.join("bin").join("yosys.exe"),
                root.join("yosys.exe"),
                root.join("bin").join("yosys"),
                root.join("yosys"),
            ] {
                if candidate.is_file() {
                    return Ok(candidate);
                }
            }
        }

        if let Ok(path_var) = env::var("PATH") {
            for dir in env::split_paths(&path_var) {
                for bin_name in ["yosys.exe", "yosys"] {
                    let candidate = dir.join(bin_name);
                    if candidate.is_file() {
                        return Ok(candidate);
                    }
                }
            }
        }

        Err(YosysError::NotFound)
    }

    /// Build the Yosys `-p` script for `write_cxxrtl -O4`.
    pub fn build_cxxrtl_script(
        source_path: &Path,
        top_module: &str,
        out_cpp: &Path,
    ) -> Result<String, YosysError> {
        let lang = HdlLanguage::from_path(source_path)
            .ok_or_else(|| YosysError::UnsupportedExtension(source_path.to_path_buf()))?;
        let src_str = yosys_path_str(source_path);
        let out_str = yosys_path_str(out_cpp);

        let read_cmd = match lang {
            HdlLanguage::Vhdl => format!("ghdl {src_str} -e {top_module}"),
            HdlLanguage::Verilog | HdlLanguage::SystemVerilog => {
                format!("read_verilog -sv {src_str}")
            }
        };

        Ok(format!(
            "{read_cmd}; hierarchy -check -top {top_module}; proc; opt; write_cxxrtl -O4 {out_str}"
        ))
    }

    /// Generate a C++ CXXRTL simulation model (`design_cxxrtl.cpp`) via `yosys`.
    pub fn generate_cxxrtl(
        &self,
        source_path: &Path,
        top_module: &str,
        out_cpp: &Path,
    ) -> Result<PathBuf, YosysError> {
        let yosys_exe = self.locate_yosys()?;
        let script = Self::build_cxxrtl_script(source_path, top_module, out_cpp)?;

        let mut cmd = Command::new(&yosys_exe);
        if let Some(child_path) = build_yosys_child_path(&yosys_exe) {
            cmd.env("PATH", child_path);
        }
        cmd.arg("-p").arg(&script);
        for arg in &self.config.extra_args {
            cmd.arg(arg);
        }

        let output = cmd.output().map_err(|source| YosysError::SpawnFailed {
            executable: yosys_exe,
            source,
        })?;

        let stdout = String::from_utf8_lossy(&output.stdout).into_owned();
        let stderr = String::from_utf8_lossy(&output.stderr).into_owned();

        if !output.status.success() {
            return Err(YosysError::SynthesisFailed {
                exit_code: output.status.code(),
                stdout,
                stderr,
            });
        }

        Ok(out_cpp.to_path_buf())
    }

    /// Build the Yosys `-p` synthesis script for `synth_xilinx -family xc7`.
    pub fn build_synth_script(
        sources: &[PathBuf],
        top_module: &str,
        out_json: &Path,
    ) -> Result<String, YosysError> {
        if sources.is_empty() {
            return Err(YosysError::NoSources);
        }

        let mut has_vhdl = false;
        let mut has_verilog = false;
        let mut normalized_sources = Vec::with_capacity(sources.len());

        for src in sources {
            let lang = HdlLanguage::from_path(src)
                .ok_or_else(|| YosysError::UnsupportedExtension(src.clone()))?;
            match lang {
                HdlLanguage::Vhdl => has_vhdl = true,
                HdlLanguage::Verilog | HdlLanguage::SystemVerilog => has_verilog = true,
            }
            normalized_sources.push(yosys_path_str(src));
        }

        if has_vhdl && has_verilog {
            return Err(YosysError::MixedLanguages);
        }

        let joined_sources = normalized_sources.join(" ");
        let out_str = yosys_path_str(out_json);

        let read_cmd = if has_vhdl {
            format!("ghdl {joined_sources} -e {top_module}")
        } else {
            format!("read_verilog -sv {joined_sources}")
        };

        Ok(format!(
            "{read_cmd}; synth_xilinx -family xc7 -top {top_module}; write_json {out_str}"
        ))
    }

    /// Build the Yosys `-p` elaboration script (pre-synthesis: `prep` + `opt_clean`).
    pub fn build_elaborate_script(
        source_path: &Path,
        top_module: &str,
        out_json: &Path,
    ) -> Result<String, YosysError> {
        let lang = HdlLanguage::from_path(source_path)
            .ok_or_else(|| YosysError::UnsupportedExtension(source_path.to_path_buf()))?;
        let src_str = yosys_path_str(source_path);
        let out_str = yosys_path_str(out_json);

        let read_cmd = match lang {
            HdlLanguage::Vhdl => format!("ghdl {src_str} -e {top_module}"),
            HdlLanguage::Verilog | HdlLanguage::SystemVerilog => {
                format!("read_verilog -sv {src_str}")
            }
        };

        Ok(format!(
            "{read_cmd}; prep -top {top_module}; opt_clean; write_json {out_str}"
        ))
    }

    /// Elaborate (but do NOT synthesize) an HDL source into a Yosys JSON
    /// preserving RTL-level operations (`$dff`, `$mux`, `$add`, …).
    pub fn elaborate_rtl(
        &self,
        source_path: &Path,
        top_module: &str,
        out_json: &Path,
    ) -> Result<YosysOutput, YosysError> {
        let yosys_exe = self.locate_yosys()?;
        let script = Self::build_elaborate_script(source_path, top_module, out_json)?;

        let mut cmd = Command::new(&yosys_exe);
        if let Some(child_path) = build_yosys_child_path(&yosys_exe) {
            cmd.env("PATH", child_path);
        }
        cmd.arg("-p").arg(&script);
        for arg in &self.config.extra_args {
            cmd.arg(arg);
        }

        let output = cmd.output().map_err(|source| YosysError::SpawnFailed {
            executable: yosys_exe,
            source,
        })?;

        let stdout = String::from_utf8_lossy(&output.stdout).into_owned();
        let stderr = String::from_utf8_lossy(&output.stderr).into_owned();

        if !output.status.success() {
            return Err(YosysError::SynthesisFailed {
                exit_code: output.status.code(),
                stdout,
                stderr,
            });
        }

        Ok(YosysOutput {
            json_path: out_json.to_path_buf(),
            stdout,
            stderr,
        })
    }

    /// Synthesize HDL sources into a Yosys XC7 JSON netlist.
    pub fn synthesize(
        &self,
        sources: &[PathBuf],
        top_module: &str,
        out_json: &Path,
    ) -> Result<YosysOutput, YosysError> {
        let yosys_exe = self.locate_yosys()?;
        let script = Self::build_synth_script(sources, top_module, out_json)?;

        let mut cmd = Command::new(&yosys_exe);
        if let Some(child_path) = build_yosys_child_path(&yosys_exe) {
            cmd.env("PATH", child_path);
        }
        cmd.arg("-p").arg(&script);
        for arg in &self.config.extra_args {
            cmd.arg(arg);
        }

        let output = cmd.output().map_err(|source| YosysError::SpawnFailed {
            executable: yosys_exe,
            source,
        })?;

        let stdout = String::from_utf8_lossy(&output.stdout).into_owned();
        let stderr = String::from_utf8_lossy(&output.stderr).into_owned();

        if !output.status.success() {
            return Err(YosysError::SynthesisFailed {
                exit_code: output.status.code(),
                stdout,
                stderr,
            });
        }

        Ok(YosysOutput {
            json_path: out_json.to_path_buf(),
            stdout,
            stderr,
        })
    }
}

fn yosys_path_str(path: &Path) -> String {
    path.to_string_lossy().replace('\\', "/")
}

/// Prepend `<oss-cad-suite>/bin` and `<oss-cad-suite>/lib` to `PATH` so Windows
/// resolves bundled DLLs (avoiding `STATUS_DLL_NOT_FOUND` / `-1073741515`).
fn build_yosys_child_path(yosys_exe: &Path) -> Option<std::ffi::OsString> {
    let bin_dir = yosys_exe.parent()?;
    let suite_root = if bin_dir.file_name().and_then(|n| n.to_str()) == Some("bin") {
        bin_dir.parent().unwrap_or(bin_dir)
    } else {
        bin_dir
    };

    let mut paths = vec![suite_root.join("bin"), suite_root.join("lib")];
    if let Some(existing) = env::var_os("PATH") {
        paths.extend(env::split_paths(&existing));
    }
    env::join_paths(paths).ok()
}
