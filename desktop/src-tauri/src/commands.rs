//! The commands the UI calls. Each one checks its input; none runs anything the UI names directly.

use crate::engine::{self, Engine, EngineStatus};
use crate::library::{self, ShortEntry};
use crate::tasks::{OutputLine, TaskInfo, TaskManager, TaskSpec};
use serde_json::Value;
use std::path::PathBuf;
use tauri::{AppHandle, State};
use tauri_plugin_opener::OpenerExt;

pub struct AppState {
    pub engine: Result<Engine, String>,
    pub node_version: Option<String>,
    pub tasks: TaskManager,
}

impl AppState {
    fn shorts_dir(&self) -> Result<PathBuf, String> {
        self.engine.as_ref().map(Engine::shorts_dir).map_err(Clone::clone)
    }
}

#[tauri::command]
pub fn engine_status(state: State<'_, AppState>) -> EngineStatus {
    engine::status(&state.engine, state.node_version.clone())
}

#[tauri::command]
pub async fn list_shorts(state: State<'_, AppState>) -> Result<Vec<ShortEntry>, String> {
    library::list(&state.shorts_dir()?)
}

#[tauri::command]
pub async fn get_short(state: State<'_, AppState>, folder: String) -> Result<ShortEntry, String> {
    library::get(&state.shorts_dir()?, &folder)
}

#[tauri::command]
pub async fn read_text(state: State<'_, AppState>, folder: String, rel: String) -> Result<String, String> {
    library::read_text(&state.shorts_dir()?, &folder, &rel)
}

#[tauri::command]
pub async fn write_upload(state: State<'_, AppState>, folder: String, metadata: Value) -> Result<(), String> {
    library::write_upload(&state.shorts_dir()?, &folder, &metadata)
}

#[tauri::command]
pub fn submit_task(state: State<'_, AppState>, spec: TaskSpec) -> Result<TaskInfo, String> {
    state.tasks.submit(&spec)
}

#[tauri::command]
pub fn cancel_task(state: State<'_, AppState>, id: u64) -> Result<(), String> {
    state.tasks.cancel(id)
}

#[tauri::command]
pub fn list_tasks(state: State<'_, AppState>) -> Vec<TaskInfo> {
    state.tasks.list()
}

#[tauri::command]
pub fn task_log(state: State<'_, AppState>, id: u64) -> Result<Vec<OutputLine>, String> {
    state.tasks.log(id)
}

/// Shows a Short's folder, or a file in it, in Explorer.
#[tauri::command]
pub fn reveal(app: AppHandle, state: State<'_, AppState>, folder: String, rel: Option<String>) -> Result<(), String> {
    let path = library::reveal_path(&state.shorts_dir()?, &folder, rel.as_deref())?;
    app.opener().reveal_item_in_dir(path).map_err(|e| e.to_string())
}

/// Opens one of the channel's videos on YouTube or in YouTube Studio, in the default browser.
#[tauri::command]
pub fn open_youtube(app: AppHandle, video_id: String, studio: bool) -> Result<(), String> {
    let valid = video_id.len() == 11 && video_id.bytes().all(|c| c.is_ascii_alphanumeric() || c == b'-' || c == b'_');
    if !valid {
        return Err(format!("\"{video_id}\" is not a YouTube video id"));
    }
    let url = if studio {
        format!("https://studio.youtube.com/video/{video_id}/edit")
    } else {
        format!("https://youtube.com/shorts/{video_id}")
    };
    app.opener().open_url(url, None::<&str>).map_err(|e| e.to_string())
}

/// Closes the app after stopping running work (asked by the UI once the creator confirms).
#[tauri::command]
pub fn quit_app(app: AppHandle, state: State<'_, AppState>) {
    let tasks = state.tasks.clone();
    std::thread::spawn(move || {
        tasks.shut_down();
        app.exit(0);
    });
}
