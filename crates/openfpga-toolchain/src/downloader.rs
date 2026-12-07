use crate::paths::{check_oss_cad_suite, resolve_ghdl_path, ToolchainStatus};
use futures_util::StreamExt;
use serde::{Deserialize, Serialize};
use std::fs::{self, File};
use std::io;
use std::path::{Path, PathBuf};
use thiserror::Error;
use tokio::io::AsyncWriteExt;
use tokio::process::Command;
use zip::ZipArchive;

/// Current stage of a toolchain download or offline import operation.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum ToolchainStage {
    Downloading,
    Extracting,
    Verifying,
    Complete,
}

/// Progress update emitted during toolchain download, extraction, and verification.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ToolchainProgress {
    pub stage: ToolchainStage,
    pub bytes_downloaded: u64,
    pub total_bytes: Option<u64>,
    pub percent: f32,
}

/// Errors returned by the managed toolchain downloader and offline importer.
#[derive(Debug, Error)]
pub enum ToolchainError {
    #[error("HTTP download failed: {0}")]
    Http(#[from] reqwest::Error),

    #[error("unexpected HTTP status {status} while downloading `{url}`")]
    HttpStatus { status: u16, url: String },

    #[error("filesystem I/O error: {0}")]
    Io(#[from] io::Error),

    #[error("ZIP archive error: {0}")]
    Zip(#[from] zip::result::ZipError),

    #[error("offline archive not found at `{0}`")]
    ArchiveNotFound(PathBuf),

    #[error("unsupported archive format `{0}` (expected .tgz, .tar.gz, .zip, or .exe)")]
    UnsupportedArchiveFormat(PathBuf),

    #[error("self-extracting archive failed with exit code {exit_code:?}: {stderr}")]
    ExtractorFailed {
        exit_code: Option<i32>,
        stderr: String,
    },

    #[error("extraction completed, but `oss-cad-suite/bin/yosys.exe` was not found under `{0}`")]
    YosysMissingAfterExtract(PathBuf),

    #[error("background extraction task failed: {0}")]
    JoinError(String),

    #[error("could not find a Windows x64 asset in the latest oss-cad-suite GitHub release")]
    ReleaseAssetNotFound,

    #[error("extraction completed, but `ghdl.exe` was not found under `{0}`")]
    GhdlMissingAfterExtract(PathBuf),

    #[error("could not find a Windows x64 .zip asset in the latest GHDL GitHub release")]
    GhdlReleaseAssetNotFound,

    #[error("{0}")]
    CommandFailed(String),
}

#[derive(Debug, Deserialize)]
struct GitHubRelease {
    #[serde(default)]
    assets: Vec<GitHubAsset>,
}

#[derive(Debug, Deserialize)]
struct GitHubAsset {
    name: String,
    browser_download_url: String,
}

const DEFAULT_LATEST_API_URL: &str =
    "https://api.github.com/repos/YosysHQ/oss-cad-suite-build/releases/latest";

/// Download a binary file (e.g. a Python installer `.exe`) from `url` to `dest_path`.
pub async fn download_binary_file<F>(
    url: &str,
    dest_path: &Path,
    on_progress: F,
) -> Result<(), ToolchainError>
where
    F: Fn(ToolchainProgress) + Send + Sync,
{
    if let Some(parent) = dest_path.parent() {
        tokio::fs::create_dir_all(parent).await?;
    }

    let response = reqwest::get(url).await?;
    if !response.status().is_success() {
        return Err(ToolchainError::HttpStatus {
            status: response.status().as_u16(),
            url: url.to_string(),
        });
    }

    let total_bytes = response.content_length();
    let mut file = tokio::fs::File::create(dest_path).await?;
    let mut stream = response.bytes_stream();
    let mut bytes_downloaded: u64 = 0;

    on_progress(ToolchainProgress {
        stage: ToolchainStage::Downloading,
        bytes_downloaded: 0,
        total_bytes,
        percent: 0.0,
    });

    while let Some(chunk) = stream.next().await {
        let data = chunk?;
        file.write_all(&data).await?;
        bytes_downloaded = bytes_downloaded.saturating_add(data.len() as u64);
        let percent = total_bytes
            .filter(|&total| total > 0)
            .map(|total| ((bytes_downloaded as f64 / total as f64) * 100.0) as f32)
            .unwrap_or(0.0);
        on_progress(ToolchainProgress {
            stage: ToolchainStage::Downloading,
            bytes_downloaded,
            total_bytes,
            percent,
        });
    }

    file.flush().await?;
    Ok(())
}

/// Query GitHub's latest `oss-cad-suite-build` release and return the
/// `browser_download_url` for `oss-cad-suite-windows-x64-*.exe` (or `.zip` fallback).
pub async fn resolve_latest_windows_asset_url() -> Result<String, ToolchainError> {
    let client = reqwest::Client::new();
    let resp = client
        .get(DEFAULT_LATEST_API_URL)
        .header(reqwest::header::USER_AGENT, "OpenFPGA-ESP")
        .send()
        .await?;

    if !resp.status().is_success() {
        return Err(ToolchainError::HttpStatus {
            status: resp.status().as_u16(),
            url: DEFAULT_LATEST_API_URL.to_string(),
        });
    }

    let body = resp.text().await?;
    let release: GitHubRelease = serde_json::from_str(&body)
        .map_err(|e| ToolchainError::Io(io::Error::new(io::ErrorKind::InvalidData, e)))?;

    if let Some(tgz) = release.assets.iter().find(|a| {
        let n = a.name.to_ascii_lowercase();
        n.starts_with("oss-cad-suite-windows-x64-") && n.ends_with(".tgz")
    }) {
        return Ok(tgz.browser_download_url.clone());
    }

    if let Some(exe) = release.assets.iter().find(|a| {
        let n = a.name.to_ascii_lowercase();
        n.starts_with("oss-cad-suite-windows-x64-") && n.ends_with(".exe")
    }) {
        return Ok(exe.browser_download_url.clone());
    }

    if let Some(zip) = release.assets.iter().find(|a| {
        let n = a.name.to_ascii_lowercase();
        n.starts_with("oss-cad-suite-windows-x64-") && n.ends_with(".zip")
    }) {
        return Ok(zip.browser_download_url.clone());
    }

    Err(ToolchainError::ReleaseAssetNotFound)
}

/// Download and install `oss-cad-suite` from `url` into `root`, emitting progress updates.
///
/// Supports `.zip` archives and official Windows `.exe` self-extracting archives.
/// When `url` is the generic GitHub `releases/latest/download/oss-cad-suite-windows-x64.*`
/// URL, it automatically resolves the dated release asset filename via the GitHub API.
pub async fn download_and_install_oss_cad_suite<F>(
    root: &Path,
    url: &str,
    on_progress: F,
) -> Result<PathBuf, ToolchainError>
where
    F: Fn(ToolchainProgress) + Send + Sync,
{
    tokio::fs::create_dir_all(root).await?;

    let resolved_url = if url.contains("YosysHQ/oss-cad-suite-build/releases/latest/download/oss-cad-suite-windows-x64") {
        resolve_latest_windows_asset_url().await?
    } else {
        url.to_string()
    };

    let clean_url = resolved_url
        .split('?')
        .next()
        .unwrap_or(&resolved_url)
        .to_ascii_lowercase();
    let ext = if clean_url.ends_with(".tar.gz") {
        "tar.gz"
    } else if clean_url.ends_with(".tgz") {
        "tgz"
    } else if clean_url.ends_with(".exe") {
        "exe"
    } else {
        "zip"
    };

    let part_path = root.join(format!("oss-cad-suite-download.{ext}.part"));
    let archive_path = root.join(format!("oss-cad-suite-download.{ext}"));

    let response = reqwest::get(&resolved_url).await?;
    if !response.status().is_success() {
        return Err(ToolchainError::HttpStatus {
            status: response.status().as_u16(),
            url: resolved_url,
        });
    }

    let total_bytes = response.content_length();
    let mut file = tokio::fs::File::create(&part_path).await?;
    let mut stream = response.bytes_stream();
    let mut bytes_downloaded: u64 = 0;

    on_progress(ToolchainProgress {
        stage: ToolchainStage::Downloading,
        bytes_downloaded: 0,
        total_bytes,
        percent: 0.0,
    });

    while let Some(chunk) = stream.next().await {
        let data = chunk?;
        file.write_all(&data).await?;
        bytes_downloaded = bytes_downloaded.saturating_add(data.len() as u64);

        let percent = total_bytes
            .filter(|&total| total > 0)
            .map(|total| ((bytes_downloaded as f64 / total as f64) * 100.0) as f32)
            .unwrap_or(0.0);

        on_progress(ToolchainProgress {
            stage: ToolchainStage::Downloading,
            bytes_downloaded,
            total_bytes,
            percent,
        });
    }

    file.flush().await?;
    drop(file);

    if archive_path.exists() {
        let _ = tokio::fs::remove_file(&archive_path).await;
    }
    tokio::fs::rename(&part_path, &archive_path).await?;

    let result = extract_archive(root, &archive_path, &on_progress).await;
    let _ = tokio::fs::remove_file(&archive_path).await;
    result
}

const DEFAULT_GHDL_LATEST_API_URL: &str =
    "https://api.github.com/repos/ghdl/ghdl/releases/latest";

/// Download and install standalone GHDL (Windows x64 `.zip`) into `<managed_root>/ghdl/`.
/// Pass `"latest"` or an empty string for `url_or_latest` to auto-resolve the latest
/// official GitHub release asset, or provide a direct `.zip` URL.
pub async fn download_and_install_ghdl<F>(
    managed_root: &Path,
    url_or_latest: &str,
    on_progress: F,
) -> Result<PathBuf, ToolchainError>
where
    F: Fn(ToolchainProgress) + Send + Sync,
{
    let ghdl_dir = managed_root.join("ghdl");
    tokio::fs::create_dir_all(&ghdl_dir).await?;

    let trimmed = url_or_latest.trim();
    let download_url = if trimmed.is_empty() || trimmed.eq_ignore_ascii_case("latest") {
        let client = reqwest::Client::builder()
            .user_agent("OpenFPGA-ESP/0.1")
            .build()?;
        let body = client
            .get(DEFAULT_GHDL_LATEST_API_URL)
            .send()
            .await?
            .error_for_status()?
            .text()
            .await?;
        let release: GitHubRelease = serde_json::from_str(&body)
            .map_err(|e| io::Error::new(io::ErrorKind::InvalidData, e))?;

        release
            .assets
            .into_iter()
            .find(|a| {
                let n = a.name.to_ascii_lowercase();
                n.ends_with(".zip")
                    && (n.contains("ucrt64") || n.contains("mingw64") || n.contains("win64"))
            })
            .ok_or(ToolchainError::GhdlReleaseAssetNotFound)?
            .browser_download_url
    } else {
        trimmed.to_string()
    };

    let archive_path = ghdl_dir.join("_ghdl_download.zip");
    download_binary_file(&download_url, &archive_path, &on_progress).await?;

    on_progress(ToolchainProgress {
        stage: ToolchainStage::Extracting,
        bytes_downloaded: 0,
        total_bytes: None,
        percent: 0.0,
    });

    let ghdl_dir_owned = ghdl_dir.clone();
    let archive_owned = archive_path.clone();
    tokio::task::spawn_blocking(move || extract_zip_sync(&archive_owned, &ghdl_dir_owned))
        .await
        .map_err(|e| ToolchainError::JoinError(e.to_string()))??;

    let _ = tokio::fs::remove_file(&archive_path).await;

    on_progress(ToolchainProgress {
        stage: ToolchainStage::Verifying,
        bytes_downloaded: 0,
        total_bytes: None,
        percent: 100.0,
    });

    let ghdl_exe = resolve_ghdl_path(managed_root)
        .ok_or_else(|| ToolchainError::GhdlMissingAfterExtract(ghdl_dir))?;

    on_progress(ToolchainProgress {
        stage: ToolchainStage::Complete,
        bytes_downloaded: 0,
        total_bytes: None,
        percent: 100.0,
    });

    Ok(ghdl_exe)
}

/// Extract a `.tgz`, `.tar.gz`, `.zip`, or Windows self-extracting `.exe` archive into `root` and verify `yosys`.
pub(crate) async fn extract_archive<F>(
    root: &Path,
    archive_path: &Path,
    on_progress: &F,
) -> Result<PathBuf, ToolchainError>
where
    F: Fn(ToolchainProgress) + Send + Sync,
{
    let lower_name = archive_path
        .file_name()
        .and_then(|n| n.to_str())
        .map(|n| n.to_ascii_lowercase())
        .unwrap_or_default();

    on_progress(ToolchainProgress {
        stage: ToolchainStage::Extracting,
        bytes_downloaded: 0,
        total_bytes: None,
        percent: 0.0,
    });

    if lower_name.ends_with(".tgz") || lower_name.ends_with(".tar.gz") {
        let output = Command::new("tar")
            .arg("-xzf")
            .arg(archive_path)
            .arg("-C")
            .arg(root)
            .output()
            .await?;
        if !output.status.success() {
            return Err(ToolchainError::ExtractorFailed {
                exit_code: output.status.code(),
                stderr: String::from_utf8_lossy(&output.stderr).into_owned(),
            });
        }
    } else if lower_name.ends_with(".zip") {
        let root_owned = root.to_path_buf();
        let archive_owned = archive_path.to_path_buf();
        tokio::task::spawn_blocking(move || extract_zip_sync(&archive_owned, &root_owned))
            .await
            .map_err(|e| ToolchainError::JoinError(e.to_string()))??;
    } else if lower_name.ends_with(".exe") {
        let out_flag = format!("-o{}", root.display());
        let output = Command::new(archive_path)
            .arg("-y")
            .arg(&out_flag)
            .output()
            .await?;
        if !output.status.success() {
            return Err(ToolchainError::ExtractorFailed {
                exit_code: output.status.code(),
                stderr: String::from_utf8_lossy(&output.stderr).into_owned(),
            });
        }
    } else {
        return Err(ToolchainError::UnsupportedArchiveFormat(
            archive_path.to_path_buf(),
        ));
    }

    on_progress(ToolchainProgress {
        stage: ToolchainStage::Verifying,
        bytes_downloaded: 0,
        total_bytes: None,
        percent: 95.0,
    });

    match check_oss_cad_suite(root) {
        ToolchainStatus::Ready { yosys_path, .. } => {
            on_progress(ToolchainProgress {
                stage: ToolchainStage::Complete,
                bytes_downloaded: 0,
                total_bytes: None,
                percent: 100.0,
            });
            Ok(yosys_path)
        }
        ToolchainStatus::NotInstalled => {
            Err(ToolchainError::YosysMissingAfterExtract(root.to_path_buf()))
        }
    }
}

fn extract_zip_sync(archive_path: &Path, target_dir: &Path) -> Result<(), ToolchainError> {
    let file = File::open(archive_path)?;
    let mut archive = ZipArchive::new(file)?;

    for i in 0..archive.len() {
        let mut entry = archive.by_index(i)?;
        let Some(rel_path) = entry.enclosed_name().map(|p| p.to_path_buf()) else {
            continue;
        };
        let out_path = target_dir.join(rel_path);

        if entry.is_dir() {
            fs::create_dir_all(&out_path)?;
        } else {
            if let Some(parent) = out_path.parent() {
                fs::create_dir_all(parent)?;
            }
            let mut out_file = File::create(&out_path)?;
            io::copy(&mut entry, &mut out_file)?;
        }
    }

    Ok(())
}
