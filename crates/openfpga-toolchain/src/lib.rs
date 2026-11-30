//! Managed `oss-cad-suite` auto-downloader and offline archive importer.

pub mod downloader;
pub mod offline;
pub mod paths;

pub use downloader::{
    download_and_install_ghdl, download_and_install_oss_cad_suite, download_binary_file,
    ToolchainError, ToolchainProgress, ToolchainStage,
};
pub use offline::import_offline_archive;
pub use paths::{
    check_oss_cad_suite, default_managed_root, resolve_ghdl_path, resolve_yosys_path,
    ToolchainStatus,
};

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs::{self, File};
    use std::io::Write;
    use std::path::PathBuf;
    use std::sync::{Arc, Mutex};
    use zip::write::SimpleFileOptions;
    use zip::ZipWriter;

    fn fresh_temp_dir(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!(
            "openfpga_toolchain_test_{name}_{}",
            std::process::id()
        ));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn empty_directory_reports_not_installed() {
        let root = fresh_temp_dir("empty");
        assert_eq!(check_oss_cad_suite(&root), ToolchainStatus::NotInstalled);
        let _ = fs::remove_dir_all(&root);
    }

    #[tokio::test]
    async fn import_offline_archive_extracts_zip_emits_progress_and_marks_ready() {
        let work_dir = fresh_temp_dir("offline_zip");
        let managed_root = work_dir.join("managed");
        let zip_path = work_dir.join("oss-cad-suite-test.zip");

        {
            let file = File::create(&zip_path).unwrap();
            let mut zip = ZipWriter::new(file);
            zip.start_file("oss-cad-suite/bin/yosys.exe", SimpleFileOptions::default())
                .unwrap();
            zip.write_all(b"dummy-yosys-binary").unwrap();
            zip.finish().unwrap();
        }

        let events: Arc<Mutex<Vec<ToolchainProgress>>> = Arc::new(Mutex::new(Vec::new()));
        let events_cb = Arc::clone(&events);

        let yosys_path = import_offline_archive(&managed_root, &zip_path, move |progress| {
            events_cb.lock().unwrap().push(progress);
        })
        .await
        .expect("offline zip import should succeed");

        assert!(yosys_path.is_file());
        assert_eq!(
            check_oss_cad_suite(&managed_root),
            ToolchainStatus::Ready {
                root_dir: managed_root.join("oss-cad-suite"),
                yosys_path: yosys_path.clone(),
            }
        );
        assert_eq!(resolve_yosys_path(&managed_root), Some(yosys_path));

        let recorded = events.lock().unwrap();
        let stages: Vec<ToolchainStage> = recorded.iter().map(|e| e.stage).collect();
        assert_eq!(
            stages,
            vec![
                ToolchainStage::Extracting,
                ToolchainStage::Verifying,
                ToolchainStage::Complete,
            ]
        );
        assert_eq!(recorded.last().unwrap().percent, 100.0);

        let _ = fs::remove_dir_all(&work_dir);
    }

    #[tokio::test]
    async fn missing_or_invalid_archive_returns_toolchain_error() {
        let work_dir = fresh_temp_dir("invalid_archive");
        let missing = work_dir.join("does_not_exist.zip");

        let err = import_offline_archive(&work_dir, &missing, |_| {})
            .await
            .unwrap_err();
        assert!(matches!(err, ToolchainError::ArchiveNotFound(_)));

        let bad_ext = work_dir.join("archive.rar");
        fs::write(&bad_ext, b"not-a-supported-archive").unwrap();
        let err = import_offline_archive(&work_dir, &bad_ext, |_| {})
            .await
            .unwrap_err();
        assert!(matches!(err, ToolchainError::UnsupportedArchiveFormat(_)));

        // Verify check_oss_cad_suite handles direct <root>/bin/yosys.exe layout too
        let direct_root = fresh_temp_dir("direct_bin_layout");
        let direct_bin = direct_root.join("bin");
        fs::create_dir_all(&direct_bin).unwrap();
        fs::write(direct_bin.join("yosys.exe"), b"").unwrap();
        assert!(matches!(
            check_oss_cad_suite(&direct_root),
            ToolchainStatus::Ready { .. }
        ));
        let _ = fs::remove_dir_all(&direct_root);

        let _ = fs::remove_dir_all(&work_dir);
    }
}
