// INVISIBLE LAYER Studio: a desktop editor over the Shorts engine.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod commands;
mod engine;
mod job;
mod library;
mod tasks;

use commands::AppState;
use tasks::{TaskEvent, TaskManager, FORCE_STOP_AFTER};
use tauri::{Emitter, Manager, WindowEvent};

fn main() {
    let engine = engine::Engine::discover();
    let node_version = engine.as_ref().ok().and_then(|e| engine::node_version(&e.node));
    let tasks = TaskManager::new(engine.clone(), FORCE_STOP_AFTER);

    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .manage(AppState { engine, node_version, tasks })
        .setup(|app| {
            let state = app.state::<AppState>();
            if let Ok(engine) = &state.engine {
                // Renders, stills and covers play from the Short folders; flags come from the engine.
                let scope = app.asset_protocol_scope();
                scope.allow_directory(engine.shorts_dir(), true)?;
                scope.allow_directory(engine.flags_dir(), false)?;
            }
            let handle = app.handle().clone();
            state.tasks.set_emitter(std::sync::Arc::new(move |event| {
                let _ = match event {
                    TaskEvent::Update(info) => handle.emit("task-update", info),
                    TaskEvent::Output(line) => handle.emit("task-output", line),
                };
            }));
            Ok(())
        })
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                let state = window.state::<AppState>();
                let active = state.tasks.active_count();
                if active > 0 && !state.tasks.is_quitting() {
                    // Work may be running: the UI asks the creator before anything is stopped.
                    api.prevent_close();
                    let _ = window.emit("close-requested", active);
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            commands::engine_status,
            commands::list_shorts,
            commands::get_short,
            commands::read_text,
            commands::write_upload,
            commands::submit_task,
            commands::cancel_task,
            commands::list_tasks,
            commands::task_log,
            commands::reveal,
            commands::open_youtube,
            commands::quit_app,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Invisible Layer Studio");
}
