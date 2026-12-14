//! Where the engine lives and which Node.js runs its scripts.

use serde::Serialize;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};

/// Overrides the engine folder (default: the repository this app is built from).
pub const ENGINE_ENV: &str = "INVISIBLE_LAYER_ENGINE";
/// Overrides the Node.js executable (default: `node` on PATH).
pub const NODE_ENV: &str = "INVISIBLE_LAYER_NODE";

/// The scripts the app starts. The engine folder must have every one of them.
pub const ENGINE_SCRIPTS: [&str; 7] = [
    "scripts/make-short.ts",
    "scripts/render.ts",
    "scripts/qa.ts",
    "scripts/still.ts",
    "scripts/approve.ts",
    "scripts/youtube.ts",
    "scripts/doctor.ts",
];

#[derive(Clone, Debug)]
pub struct Engine {
    pub root: PathBuf,
    pub node: PathBuf,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct EngineStatus {
    pub ok: bool,
    pub root: Option<String>,
    pub shorts_dir: Option<String>,
    pub flags_dir: Option<String>,
    pub node: Option<String>,
    pub node_version: Option<String>,
    pub problem: Option<String>,
    pub root_override: Option<String>,
}

impl Engine {
    pub fn discover() -> Result<Engine, String> {
        let root = match std::env::var_os(ENGINE_ENV) {
            Some(path) => PathBuf::from(path),
            None => default_root(),
        };
        check_root(&root)?;
        let node = match std::env::var_os(NODE_ENV) {
            Some(path) => PathBuf::from(path),
            None => find_on_path(node_exe()).ok_or_else(|| {
                format!("Node.js was not found on PATH. Install Node 24 or set {NODE_ENV} to node.exe.")
            })?,
        };
        Ok(Engine { root, node })
    }

    pub fn shorts_dir(&self) -> PathBuf {
        self.root.join("shorts")
    }

    pub fn flags_dir(&self) -> PathBuf {
        self.root.join("public").join("flags")
    }
}

/// The repository this app is built from: `desktop/src-tauri` sits two levels inside it.
fn default_root() -> PathBuf {
    let manifest = Path::new(env!("CARGO_MANIFEST_DIR"));
    manifest
        .parent()
        .and_then(Path::parent)
        .map(Path::to_path_buf)
        .unwrap_or_else(|| manifest.to_path_buf())
}

/// Checks that a folder is the INVISIBLE LAYER engine: its package name and the scripts the app runs.
pub fn check_root(root: &Path) -> Result<(), String> {
    let manifest = root.join("package.json");
    let text = fs::read_to_string(&manifest)
        .map_err(|e| format!("{} is not the engine folder (no package.json: {e}).", root.display()))?;
    let value: serde_json::Value =
        serde_json::from_str(&text).map_err(|e| format!("{} could not be read: {e}", manifest.display()))?;
    if value.get("name").and_then(|n| n.as_str()) != Some("invisible-layer-engine") {
        return Err(format!("{} is not the INVISIBLE LAYER engine folder.", root.display()));
    }
    for script in ENGINE_SCRIPTS {
        if !root.join(script).is_file() {
            return Err(format!("The engine folder has no {script}."));
        }
    }
    Ok(())
}

fn node_exe() -> &'static str {
    if cfg!(windows) {
        "node.exe"
    } else {
        "node"
    }
}

fn find_on_path(exe: &str) -> Option<PathBuf> {
    let path = std::env::var_os("PATH")?;
    std::env::split_paths(&path).map(|dir| dir.join(exe)).find(|candidate| candidate.is_file())
}

/// `node --version`, or None when it does not answer.
pub fn node_version(node: &Path) -> Option<String> {
    let mut command = Command::new(node);
    command.arg("--version").stdin(Stdio::null()).stderr(Stdio::null());
    crate::job::hide_window(&mut command);
    let output = command.output().ok()?;
    output
        .status
        .success()
        .then(|| String::from_utf8_lossy(&output.stdout).trim().to_string())
}

pub fn status(engine: &Result<Engine, String>, node_version: Option<String>) -> EngineStatus {
    let root_override = std::env::var(ENGINE_ENV).ok();
    match engine {
        Ok(engine) => EngineStatus {
            ok: true,
            root: Some(engine.root.display().to_string()),
            shorts_dir: Some(engine.shorts_dir().display().to_string()),
            flags_dir: Some(engine.flags_dir().display().to_string()),
            node: Some(engine.node.display().to_string()),
            node_version,
            problem: None,
            root_override,
        },
        Err(problem) => EngineStatus {
            ok: false,
            root: None,
            shorts_dir: None,
            flags_dir: None,
            node: None,
            node_version: None,
            problem: Some(problem.clone()),
            root_override,
        },
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn fake_engine(name: &str) -> tempfile::TempDir {
        let dir = tempfile::tempdir().unwrap();
        fs::write(dir.path().join("package.json"), format!(r#"{{"name":"{name}"}}"#)).unwrap();
        fs::create_dir_all(dir.path().join("scripts")).unwrap();
        for script in ENGINE_SCRIPTS {
            fs::write(dir.path().join(script), "").unwrap();
        }
        dir
    }

    #[test]
    fn accepts_the_engine_folder() {
        let dir = fake_engine("invisible-layer-engine");
        assert!(check_root(dir.path()).is_ok());
    }

    #[test]
    fn refuses_another_package() {
        let dir = fake_engine("something-else");
        assert!(check_root(dir.path()).unwrap_err().contains("not the INVISIBLE LAYER engine"));
    }

    #[test]
    fn refuses_a_folder_missing_a_script() {
        let dir = fake_engine("invisible-layer-engine");
        fs::remove_file(dir.path().join("scripts/approve.ts")).unwrap();
        assert!(check_root(dir.path()).unwrap_err().contains("scripts/approve.ts"));
    }

    #[test]
    fn the_default_root_is_this_repository() {
        assert!(default_root().join("desktop").join("src-tauri").join("Cargo.toml").is_file());
    }
}
