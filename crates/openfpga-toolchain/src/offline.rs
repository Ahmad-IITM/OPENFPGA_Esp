use crate::downloader::{extract_archive, ToolchainError, ToolchainProgress};
use std::path::{Path, PathBuf};

/// Import a locally stored `oss-cad-suite` `.tgz`, `.tar.gz`, `.zip`, or `.exe`
/// archive into `root` without requiring internet access.
pub async fn import_offline_archive<F>(
    root: &Path,
    archive_path: &Path,
    on_progress: F,
) -> Result<PathBuf, ToolchainError>
where
    F: Fn(ToolchainProgress) + Send + Sync,
{
    if !archive_path.is_file() {
        return Err(ToolchainError::ArchiveNotFound(archive_path.to_path_buf()));
    }

    tokio::fs::create_dir_all(root).await?;
    extract_archive(root, archive_path, &on_progress).await
}
