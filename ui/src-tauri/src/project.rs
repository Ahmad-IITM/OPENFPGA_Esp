use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};

pub const DEFAULT_PART: &str = "xc7z020clg400-1";

/// Serializable `openfpga.json` manifest stored at the root of a project folder.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ProjectManifest {
    pub name: String,
    pub part: String,
    pub top_module: String,
    pub top_tb: String,
    pub design_sources: Vec<String>,
    pub sim_sources: Vec<String>,
    pub constraints: Vec<String>,
}

/// Complete project state returned to the frontend.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ProjectState {
    pub project_dir: String,
    pub manifest: ProjectManifest,
    pub files: HashMap<String, String>,
}

fn normalize_rel_path(category: &str, raw_rel: &str) -> Result<String, String> {
    let clean = raw_rel.trim().replace('\\', "/");
    if clean.is_empty() || clean.contains("..") || Path::new(&clean).is_absolute() {
        return Err(format!("Invalid relative file path: `{raw_rel}`"));
    }

    let prefix = match category {
        "design" | "rtl" => "rtl",
        "sim" | "simulation" => "sim",
        "xdc" | "constraint" | "constraints" => "xdc",
        _ => return Err(format!("Unknown source category: `{category}`")),
    };

    if clean.starts_with("rtl/") || clean.starts_with("sim/") || clean.starts_with("xdc/") {
        Ok(clean)
    } else {
        Ok(format!("{prefix}/{clean}"))
    }
}

fn write_manifest(root: &Path, manifest: &ProjectManifest) -> Result<(), String> {
    let manifest_path = root.join("openfpga.json");
    let json = serde_json::to_string_pretty(manifest).map_err(|e| e.to_string())?;
    fs::write(manifest_path, json).map_err(|e| e.to_string())
}

fn read_manifest(root: &Path) -> Result<ProjectManifest, String> {
    let manifest_path = root.join("openfpga.json");
    if !manifest_path.is_file() {
        return Err(format!(
            "No openfpga.json found in `{}`",
            root.display()
        ));
    }
    let raw = fs::read_to_string(&manifest_path).map_err(|e| e.to_string())?;
    serde_json::from_str(&raw).map_err(|e| format!("Invalid openfpga.json: {e}"))
}

fn load_project_files(root: &Path, manifest: &ProjectManifest) -> HashMap<String, String> {
    let mut files = HashMap::new();
    for rel in manifest
        .design_sources
        .iter()
        .chain(manifest.sim_sources.iter())
        .chain(manifest.constraints.iter())
    {
        let abs = root.join(rel);
        if let Ok(content) = fs::read_to_string(&abs) {
            files.insert(rel.clone(), content);
        }
    }
    files
}

/// Create a new empty project folder `<project_dir>/<project_name>/` with `rtl/`,
/// `sim/`, `xdc/` subfolders and `openfpga.json` (no auto-generated starter files).
pub fn create_project_on_disk(
    project_dir: &str,
    project_name: &str,
    _default_lang: &str,
) -> Result<ProjectState, String> {
    let clean_name = project_name.trim();
    if clean_name.is_empty() {
        return Err("Project name cannot be empty.".to_string());
    }

    let root = PathBuf::from(project_dir.trim()).join(clean_name);
    fs::create_dir_all(root.join("rtl")).map_err(|e| e.to_string())?;
    fs::create_dir_all(root.join("sim")).map_err(|e| e.to_string())?;
    fs::create_dir_all(root.join("xdc")).map_err(|e| e.to_string())?;

    let manifest = ProjectManifest {
        name: clean_name.to_string(),
        part: DEFAULT_PART.to_string(),
        top_module: String::new(),
        top_tb: String::new(),
        design_sources: Vec::new(),
        sim_sources: Vec::new(),
        constraints: Vec::new(),
    };
    write_manifest(&root, &manifest)?;

    Ok(ProjectState {
        project_dir: root.to_string_lossy().into_owned(),
        manifest,
        files: HashMap::new(),
    })
}

/// Open an existing project directory containing `openfpga.json`.
pub fn open_project_from_disk(project_dir: &str) -> Result<ProjectState, String> {
    let root = PathBuf::from(project_dir.trim());
    let manifest = read_manifest(&root)?;
    let files = load_project_files(&root, &manifest);

    Ok(ProjectState {
        project_dir: root.to_string_lossy().into_owned(),
        manifest,
        files,
    })
}

/// Add a new source/constraint file to the project and update `openfpga.json`.
pub fn add_project_file_on_disk(
    project_dir: &str,
    category: &str,
    rel_path: &str,
    content: &str,
) -> Result<ProjectState, String> {
    let root = PathBuf::from(project_dir.trim());
    let mut manifest = read_manifest(&root)?;
    let normalized = normalize_rel_path(category, rel_path)?;

    let abs = root.join(&normalized);
    if let Some(parent) = abs.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    fs::write(&abs, content).map_err(|e| e.to_string())?;

    let target_list = match category {
        "design" | "rtl" => &mut manifest.design_sources,
        "sim" | "simulation" => &mut manifest.sim_sources,
        "xdc" | "constraint" | "constraints" => &mut manifest.constraints,
        _ => return Err(format!("Unknown source category: `{category}`")),
    };
    if !target_list.contains(&normalized) {
        target_list.push(normalized);
    }

    write_manifest(&root, &manifest)?;
    let files = load_project_files(&root, &manifest);

    Ok(ProjectState {
        project_dir: root.to_string_lossy().into_owned(),
        manifest,
        files,
    })
}

/// Save edited file contents back to disk inside the project.
pub fn save_project_file_on_disk(
    project_dir: &str,
    rel_path: &str,
    content: &str,
) -> Result<(), String> {
    let clean = rel_path.trim().replace('\\', "/");
    if clean.is_empty() || clean.contains("..") || Path::new(&clean).is_absolute() {
        return Err(format!("Invalid relative file path: `{rel_path}`"));
    }
    let abs = PathBuf::from(project_dir.trim()).join(&clean);
    if let Some(parent) = abs.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    fs::write(abs, content).map_err(|e| e.to_string())
}

/// Update `top_module` or `top_tb` in `openfpga.json`.
pub fn set_top_module_on_disk(
    project_dir: &str,
    top_module: &str,
    is_sim: bool,
) -> Result<ProjectManifest, String> {
    let root = PathBuf::from(project_dir.trim());
    let mut manifest = read_manifest(&root)?;
    if is_sim {
        manifest.top_tb = top_module.trim().to_string();
    } else {
        manifest.top_module = top_module.trim().to_string();
    }
    write_manifest(&root, &manifest)?;
    Ok(manifest)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::{SystemTime, UNIX_EPOCH};

    fn temp_workspace(tag: &str) -> PathBuf {
        let nonce = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_nanos())
            .unwrap_or(0);
        let dir = std::env::temp_dir().join(format!("openfpga_proj_{tag}_{nonce}"));
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn project_create_add_save_and_open_round_trip() {
        let base = temp_workspace("roundtrip");
        let base_str = base.to_string_lossy().into_owned();

        let created = create_project_on_disk(&base_str, "demo_proj", "sv").unwrap();
        assert_eq!(created.manifest.name, "demo_proj");
        assert_eq!(created.manifest.part, DEFAULT_PART);
        assert!(created.manifest.top_module.is_empty());
        assert!(created.manifest.top_tb.is_empty());
        assert!(created.manifest.design_sources.is_empty());
        assert!(created.manifest.sim_sources.is_empty());
        assert!(created.manifest.constraints.is_empty());
        assert!(created.files.is_empty());

        // Add a new Verilog module
        let updated = add_project_file_on_disk(
            &created.project_dir,
            "design",
            "alu_core.v",
            "module alu_core(input wire a, output wire y); assign y = a; endmodule\n",
        )
        .unwrap();
        assert_eq!(updated.manifest.design_sources, vec!["rtl/alu_core.v"]);
        assert!(updated.files.contains_key("rtl/alu_core.v"));

        // Save edited contents and update top module
        save_project_file_on_disk(
            &created.project_dir,
            "rtl/alu_core.v",
            "module alu_core(input wire a, output wire y); assign y = ~a; endmodule\n",
        )
        .unwrap();
        let new_manifest =
            set_top_module_on_disk(&created.project_dir, "alu_core", false).unwrap();
        assert_eq!(new_manifest.top_module, "alu_core");

        // Re-open from disk and verify persistence
        let reopened = open_project_from_disk(&created.project_dir).unwrap();
        assert_eq!(reopened.manifest.top_module, "alu_core");
        assert!(reopened
            .files
            .get("rtl/alu_core.v")
            .unwrap()
            .contains("assign y = ~a;"));

        let _ = fs::remove_dir_all(&base);
    }
}
