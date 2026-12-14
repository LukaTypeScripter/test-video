//! Runs engine scripts for the UI.
//!
//! The UI never sends a command line: it sends a `TaskSpec`, and only the engine's own scripts run,
//! with arguments checked here and passed without a shell. Heavy work (generate, render, QA, stills,
//! approval, cover, upload) runs one task at a time in a queue, so two renders never fight over the
//! machine; quick checks run at once. Output streams to the UI as it arrives. Cancelling asks the
//! script to stop through stdin (see the engine's scripts/lib/parent-cancel.ts), then stops the whole
//! process tree if it has not exited after a grace period, or at once on a second request.

use crate::engine::Engine;
use crate::job::{self, ProcessTree};
use crate::library;
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet, VecDeque};
use std::io::{Read, Write};
use std::path::Path;
use std::process::{ChildStdin, Command, ExitStatus, Stdio};
use std::sync::{Arc, Mutex, MutexGuard, OnceLock};
use std::thread;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

/// Tells the engine's scripts that a "cancel" line on stdin means Ctrl+C.
pub const CANCEL_ENV: &str = "INVISIBLE_LAYER_CANCEL_STDIN";
/// How long a script gets to stop cleanly before its process tree is stopped.
pub const FORCE_STOP_AFTER: Duration = Duration::from_secs(20);
const LOG_LINES: usize = 5000;
const HISTORY: usize = 100;
const MAX_TEXT: usize = 4000;

/// The options of scripts/make-short.ts that create a new Short.
const MAKE_SHORT_FLAGS: [&str; 19] = [
    "id", "slug", "title", "generator", "count", "algorithm", "rings", "states", "legs", "per-ring", "radius",
    "seconds", "fps", "seed", "note", "key", "scale", "material", "reverb",
];

#[derive(Deserialize, Serialize, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum Preset {
    Preview,
    Standard,
    High,
}

impl Preset {
    fn as_str(self) -> &'static str {
        match self {
            Preset::Preview => "preview",
            Preset::Standard => "standard",
            Preset::High => "high",
        }
    }
}

/// What the UI asks for. Folders are Short folder names such as "S0006-south-8-doors".
#[derive(Deserialize, Clone, Debug)]
#[serde(tag = "kind", rename_all = "kebab-case", rename_all_fields = "camelCase")]
pub enum TaskSpec {
    /// A new Short: make-short's options as (name, value) pairs, names without dashes.
    MakeShort { flags: Vec<(String, String)> },
    Regenerate { folder: String, force: bool },
    Render { folder: String, preset: Preset, retry: Option<String> },
    Qa { folder: String, render: Option<String> },
    Still { folder: String, frames: Vec<u32>, scale: f64, safe_area: bool },
    /// The creator's approval of one final render, in their words.
    Approve { folder: String, render: String, note: String },
    YoutubeCheck { folder: String },
    YoutubeCover { folder: String },
    YoutubeUpload { folder: String },
    Doctor,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Lane {
    /// One at a time, in order.
    Queue,
    /// Starts at once.
    Immediate,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Plan {
    pub kind: &'static str,
    pub title: String,
    pub folder: Option<String>,
    pub script: &'static str,
    pub args: Vec<String>,
    pub lane: Lane,
}

impl Plan {
    pub fn command_line(&self) -> String {
        let mut parts = vec!["node".to_string(), self.script.to_string()];
        parts.extend(self.args.iter().map(|arg| {
            if arg.is_empty() || arg.contains([' ', '"', '\'']) {
                format!("\"{}\"", arg.replace('"', "\\\""))
            } else {
                arg.clone()
            }
        }));
        parts.join(" ")
    }
}

fn check_text(name: &str, value: &str) -> Result<(), String> {
    if value.contains('\0') {
        return Err(format!("--{name} contains a NUL character"));
    }
    if value.chars().count() > MAX_TEXT {
        return Err(format!("--{name} is longer than {MAX_TEXT} characters"));
    }
    Ok(())
}

/// Turns a request into the script and arguments to run, or says why it cannot run.
pub fn plan(spec: &TaskSpec, shorts_dir: &Path) -> Result<Plan, String> {
    let existing = |folder: &str| -> Result<String, String> {
        library::short_dir(shorts_dir, folder)?;
        Ok(format!("shorts/{folder}"))
    };
    let queued = |kind: &'static str, title: String, folder: &str, script: &'static str, args: Vec<String>| Plan {
        kind,
        title,
        folder: Some(folder.to_string()),
        script,
        args,
        lane: Lane::Queue,
    };

    match spec {
        TaskSpec::MakeShort { flags } => {
            let mut seen = HashSet::new();
            let mut args = Vec::new();
            for (name, value) in flags {
                if !MAKE_SHORT_FLAGS.contains(&name.as_str()) {
                    return Err(format!("make-short has no --{name} option"));
                }
                if !seen.insert(name.as_str()) {
                    return Err(format!("--{name} is given twice"));
                }
                check_text(name, value)?;
                // --name=value: a value that starts with a dash is still read as the value.
                args.push(format!("--{name}={value}"));
            }
            let value = |name: &str| flags.iter().find(|(n, _)| n == name).map(|(_, v)| v.as_str());
            let id = value("id").ok_or("A new Short needs an id")?;
            let slug = value("slug").ok_or("A new Short needs a slug")?;
            if value("title").is_none_or(|t| t.trim().is_empty()) {
                return Err("A new Short needs a working title".into());
            }
            if !library::is_short_id(id) {
                return Err(format!("\"{id}\" is not a Short id like S0007"));
            }
            if !library::is_slug(slug) {
                return Err(format!("\"{slug}\" is not a slug: lowercase words joined by dashes"));
            }
            let folder = format!("{id}-{slug}");
            let taken = std::fs::read_dir(shorts_dir)
                .map(|entries| {
                    entries
                        .filter_map(Result::ok)
                        .any(|e| e.file_name().to_string_lossy().starts_with(&format!("{id}-")))
                })
                .unwrap_or(false);
            if taken {
                return Err(format!("{id} is already used by another Short"));
            }
            Ok(queued("make-short", format!("Create {folder}"), &folder, "scripts/make-short.ts", args))
        }
        TaskSpec::Regenerate { folder, force } => {
            let mut args = vec![existing(folder)?];
            if *force {
                args.push("--force".into());
            }
            Ok(queued("generate", format!("Generate {folder}"), folder, "scripts/make-short.ts", args))
        }
        TaskSpec::Render { folder, preset, retry } => {
            let mut args = vec![existing(folder)?, format!("--preset={}", preset.as_str())];
            let mut title = format!("Render {folder} · {}", preset.as_str());
            if let Some(job) = retry {
                if !library::is_job_id(job) {
                    return Err(format!("\"{job}\" is not a render job id"));
                }
                if !shorts_dir.join(folder).join("output").join("jobs").join(format!("{job}.json")).is_file() {
                    return Err(format!("{folder} has no render job {job}"));
                }
                args = vec![args.remove(0), format!("--retry={job}")];
                title = format!("Retry {job} · {folder}");
            }
            Ok(queued("render", title, folder, "scripts/render.ts", args))
        }
        TaskSpec::Qa { folder, render } => {
            let mut args = vec![existing(folder)?];
            let mut title = format!("QA {folder}");
            if let Some(rel) = render {
                if !library::is_render_rel(rel) || !shorts_dir.join(folder).join(rel).is_file() {
                    return Err(format!("{rel} is not a render of {folder}"));
                }
                args.push(format!("--render={rel}"));
                title = format!("QA {folder} · {}", rel.rsplit('/').next().unwrap_or(rel));
            }
            Ok(queued("qa", title, folder, "scripts/qa.ts", args))
        }
        TaskSpec::Still { folder, frames, scale, safe_area } => {
            if frames.is_empty() || frames.len() > 12 {
                return Err("Pick between 1 and 12 frames".into());
            }
            if frames.iter().any(|f| *f > 216_000) {
                return Err("A frame number is past the longest possible Short".into());
            }
            if !scale.is_finite() || !(0.1..=1.0).contains(scale) {
                return Err("The still scale must be between 0.1 and 1".into());
            }
            let list = frames.iter().map(u32::to_string).collect::<Vec<_>>().join(",");
            let mut args = vec![existing(folder)?, format!("--frames={list}"), format!("--scale={scale}")];
            if *safe_area {
                args.push("--safe-area".into());
            }
            Ok(queued("still", format!("Stills {folder} · frame {list}"), folder, "scripts/still.ts", args))
        }
        TaskSpec::Approve { folder, render, note } => {
            let item = existing(folder)?;
            if !render.starts_with("output/") || !library::is_render_rel(render) {
                return Err("Only a final render (output/final-vNNN.mp4) can be approved".into());
            }
            if !shorts_dir.join(folder).join(render).is_file() {
                return Err(format!("{render} does not exist"));
            }
            let note = note.trim();
            if note.chars().count() < 10 {
                return Err("The approval note needs at least 10 characters: who approved, when, in their words".into());
            }
            check_text("note", note)?;
            let args = vec![item, format!("--note={note}"), format!("--render={render}")];
            let name = render.rsplit('/').next().unwrap_or(render);
            Ok(queued("approve", format!("Approve {folder} · {name}"), folder, "scripts/approve.ts", args))
        }
        TaskSpec::YoutubeCheck { folder } => Ok(Plan {
            lane: Lane::Immediate,
            ..queued("youtube-check", format!("Upload check {folder}"), folder, "scripts/youtube.ts", vec![
                "check".into(),
                existing(folder)?,
            ])
        }),
        TaskSpec::YoutubeCover { folder } => Ok(queued(
            "youtube-cover",
            format!("Cover {folder}"),
            folder,
            "scripts/youtube.ts",
            vec!["cover".into(), existing(folder)?],
        )),
        TaskSpec::YoutubeUpload { folder } => Ok(queued(
            "youtube-upload",
            format!("Upload {folder} to YouTube (Private)"),
            folder,
            "scripts/youtube.ts",
            vec!["upload".into(), existing(folder)?],
        )),
        TaskSpec::Doctor => Ok(Plan {
            kind: "doctor",
            title: "Engine doctor".into(),
            folder: None,
            script: "scripts/doctor.ts",
            args: Vec::new(),
            lane: Lane::Immediate,
        }),
    }
}

#[derive(Serialize, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum TaskStatus {
    Queued,
    Running,
    Succeeded,
    Failed,
    Cancelled,
}

impl TaskStatus {
    fn is_done(self) -> bool {
        matches!(self, TaskStatus::Succeeded | TaskStatus::Failed | TaskStatus::Cancelled)
    }
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct TaskInfo {
    pub id: u64,
    pub kind: &'static str,
    pub title: String,
    pub folder: Option<String>,
    pub command: String,
    pub status: TaskStatus,
    pub queued_at: u64,
    pub started_at: Option<u64>,
    pub finished_at: Option<u64>,
    pub exit_code: Option<i32>,
    pub cancel_requested: bool,
    pub force_stopped: bool,
    pub error: Option<String>,
    pub last_line: Option<String>,
}

/// One line of a script's output. A live line (a progress line redrawn with a carriage return)
/// may be replaced by the next line that has `replace` set.
#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct OutputLine {
    pub id: u64,
    pub stream: &'static str,
    pub text: String,
    pub replace: bool,
    pub live: bool,
}

pub enum TaskEvent {
    Update(TaskInfo),
    Output(OutputLine),
}

pub type Emitter = Arc<dyn Fn(TaskEvent) + Send + Sync>;

/// Adds a line to a log, replacing the last line when it is live and the new one replaces.
pub fn push_line(log: &mut VecDeque<OutputLine>, line: OutputLine) {
    if line.replace {
        if let Some(last) = log.back_mut() {
            if last.live && last.stream == line.stream {
                *last = line;
                return;
            }
        }
    }
    log.push_back(line);
    if log.len() > LOG_LINES {
        log.pop_front();
    }
}

#[derive(Debug, PartialEq)]
pub struct Segment {
    pub text: String,
    pub replace: bool,
    pub live: bool,
}

/// Splits a byte stream into lines, treating a carriage return without a line feed as a progress
/// line being redrawn in place (the render's "12/900 rendered" counter).
#[derive(Default)]
pub struct LineSplitter {
    pending: Vec<u8>,
    live_open: bool,
    last_live: String,
    saw_cr: bool,
}

impl LineSplitter {
    pub fn feed(&mut self, bytes: &[u8], out: &mut Vec<Segment>) {
        for &byte in bytes {
            if self.saw_cr {
                self.saw_cr = false;
                if byte == b'\n' {
                    self.end_line(out);
                    continue;
                }
                self.carriage_return(out);
            }
            match byte {
                b'\r' => self.saw_cr = true,
                b'\n' => self.end_line(out),
                _ => self.pending.push(byte),
            }
        }
        // A progress line has no line end until the work is done: show what has arrived.
        if self.live_open && !self.saw_cr && !self.pending.is_empty() {
            self.last_live = clean(&self.pending);
            out.push(Segment { text: self.last_live.clone(), replace: true, live: true });
        }
    }

    pub fn finish(&mut self, out: &mut Vec<Segment>) {
        if self.saw_cr {
            self.saw_cr = false;
            self.carriage_return(out);
        }
        if !self.pending.is_empty() || self.live_open {
            self.end_line(out);
        }
    }

    fn carriage_return(&mut self, out: &mut Vec<Segment>) {
        if !self.pending.is_empty() {
            self.last_live = clean(&self.pending);
            out.push(Segment { text: self.last_live.clone(), replace: self.live_open, live: true });
            self.pending.clear();
        }
        self.live_open = true;
    }

    fn end_line(&mut self, out: &mut Vec<Segment>) {
        let text = if self.pending.is_empty() && self.live_open {
            std::mem::take(&mut self.last_live)
        } else {
            clean(&self.pending)
        };
        out.push(Segment { text, replace: self.live_open, live: false });
        self.pending.clear();
        self.live_open = false;
    }
}

/// UTF-8 text without terminal colour codes or trailing spaces.
fn clean(bytes: &[u8]) -> String {
    let text = String::from_utf8_lossy(bytes);
    let mut out = String::with_capacity(text.len());
    let mut chars = text.chars().peekable();
    while let Some(c) = chars.next() {
        if c == '\u{1b}' && chars.peek() == Some(&'[') {
            chars.next();
            for next in chars.by_ref() {
                if next.is_ascii_alphabetic() {
                    break;
                }
            }
        } else {
            out.push(c);
        }
    }
    out.trim_end().to_string()
}

fn now_ms() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_millis() as u64)
}

struct Task {
    info: TaskInfo,
    plan: Plan,
    log: VecDeque<OutputLine>,
    stdin: Option<ChildStdin>,
    tree: Option<ProcessTree>,
}

#[derive(Default)]
struct State {
    next_id: u64,
    tasks: HashMap<u64, Task>,
    /// Newest first.
    order: VecDeque<u64>,
    queue: VecDeque<u64>,
    running_queued_task: Option<u64>,
    quitting: bool,
}

struct Shared {
    engine: Result<Engine, String>,
    force_after: Duration,
    state: Mutex<State>,
    emitter: OnceLock<Emitter>,
}

#[derive(Clone)]
pub struct TaskManager {
    shared: Arc<Shared>,
}

impl TaskManager {
    pub fn new(engine: Result<Engine, String>, force_after: Duration) -> TaskManager {
        TaskManager {
            shared: Arc::new(Shared { engine, force_after, state: Mutex::new(State::default()), emitter: OnceLock::new() }),
        }
    }

    pub fn set_emitter(&self, emitter: Emitter) {
        let _ = self.shared.emitter.set(emitter);
    }

    fn lock(&self) -> MutexGuard<'_, State> {
        self.shared.state.lock().unwrap_or_else(std::sync::PoisonError::into_inner)
    }

    fn emit(&self, event: TaskEvent) {
        if let Some(emit) = self.shared.emitter.get() {
            emit(event);
        }
    }

    pub fn submit(&self, spec: &TaskSpec) -> Result<TaskInfo, String> {
        let engine = self.shared.engine.as_ref().map_err(Clone::clone)?;
        let plan = plan(spec, &engine.shorts_dir())?;
        let mut state = self.lock();
        if state.quitting {
            return Err("The app is closing".into());
        }
        // One approval or upload at a time per Short: a second click must not queue a duplicate.
        if matches!(plan.kind, "approve" | "youtube-upload" | "make-short") {
            let duplicate = state.tasks.values().any(|t| {
                !t.info.status.is_done() && t.plan.kind == plan.kind && t.plan.folder == plan.folder
            });
            if duplicate {
                return Err(format!("{} is already queued or running", plan.title));
            }
        }
        state.next_id += 1;
        let id = state.next_id;
        let info = TaskInfo {
            id,
            kind: plan.kind,
            title: plan.title.clone(),
            folder: plan.folder.clone(),
            command: plan.command_line(),
            status: TaskStatus::Queued,
            queued_at: now_ms(),
            started_at: None,
            finished_at: None,
            exit_code: None,
            cancel_requested: false,
            force_stopped: false,
            error: None,
            last_line: None,
        };
        let lane = plan.lane;
        state.tasks.insert(id, Task { info: info.clone(), plan, log: VecDeque::new(), stdin: None, tree: None });
        state.order.push_front(id);
        Self::trim_history(&mut state);
        if lane == Lane::Queue {
            state.queue.push_back(id);
        }
        drop(state);
        self.emit(TaskEvent::Update(info));
        if lane == Lane::Immediate {
            self.start(id);
        } else {
            self.pump();
        }
        self.info(id)
    }

    fn trim_history(state: &mut State) {
        while state.order.len() > HISTORY {
            let Some(pos) = state.order.iter().rposition(|id| state.tasks[id].info.status.is_done()) else { break };
            if let Some(id) = state.order.remove(pos) {
                state.tasks.remove(&id);
            }
        }
    }

    fn info(&self, id: u64) -> Result<TaskInfo, String> {
        self.lock().tasks.get(&id).map(|t| t.info.clone()).ok_or_else(|| format!("No task {id}"))
    }

    /// Starts the next queued task when none is running.
    fn pump(&self) {
        let next = {
            let mut state = self.lock();
            if state.running_queued_task.is_some() || state.quitting {
                return;
            }
            let Some(id) = state.queue.pop_front() else { return };
            state.running_queued_task = Some(id);
            id
        };
        self.start(next);
    }

    fn start(&self, id: u64) {
        let Ok(engine) = self.shared.engine.clone() else { return };
        let Some(plan) = self.lock().tasks.get(&id).map(|t| t.plan.clone()) else { return };

        let mut command = Command::new(&engine.node);
        command
            .arg(plan.script)
            .args(&plan.args)
            .current_dir(&engine.root)
            .env(CANCEL_ENV, "1")
            .env("NO_COLOR", "1")
            .env("FORCE_COLOR", "0")
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped());
        job::hide_window(&mut command);

        let started = command
            .spawn()
            .map_err(|e| format!("Could not start Node.js ({}): {e}", engine.node.display()))
            .and_then(|mut child| job::attach(&mut child).map(|tree| (child, tree)));
        let (mut child, tree) = match started {
            Ok(started) => started,
            Err(error) => {
                self.finish(id, Err(error));
                return;
            }
        };

        let stdout = child.stdout.take();
        let stderr = child.stderr.take();
        let info = {
            let mut state = self.lock();
            let Some(task) = state.tasks.get_mut(&id) else { return };
            task.info.status = TaskStatus::Running;
            task.info.started_at = Some(now_ms());
            task.stdin = child.stdin.take();
            task.tree = Some(tree);
            task.info.clone()
        };
        self.emit(TaskEvent::Update(info));

        let mut readers = Vec::new();
        if let Some(out) = stdout {
            readers.push(self.read_output(id, "out", out));
        }
        if let Some(err) = stderr {
            readers.push(self.read_output(id, "err", err));
        }
        let manager = self.clone();
        thread::spawn(move || {
            let status = child.wait().map_err(|e| format!("Lost track of the script: {e}"));
            for reader in readers {
                let _ = reader.join();
            }
            manager.finish(id, status);
        });
    }

    fn read_output(&self, id: u64, stream: &'static str, mut input: impl Read + Send + 'static) -> thread::JoinHandle<()> {
        let manager = self.clone();
        thread::spawn(move || {
            let mut splitter = LineSplitter::default();
            let mut buffer = [0u8; 8192];
            let mut segments = Vec::new();
            loop {
                let read = input.read(&mut buffer);
                match read {
                    Ok(0) | Err(_) => splitter.finish(&mut segments),
                    Ok(n) => splitter.feed(&buffer[..n], &mut segments),
                }
                manager.record_output(id, stream, &mut segments);
                if !matches!(read, Ok(n) if n > 0) {
                    break;
                }
            }
        })
    }

    fn record_output(&self, id: u64, stream: &'static str, segments: &mut Vec<Segment>) {
        if segments.is_empty() {
            return;
        }
        let lines: Vec<OutputLine> = segments
            .drain(..)
            .map(|s| OutputLine { id, stream, text: s.text, replace: s.replace, live: s.live })
            .collect();
        {
            let mut state = self.lock();
            let Some(task) = state.tasks.get_mut(&id) else { return };
            for line in &lines {
                if !line.text.trim().is_empty() {
                    task.info.last_line = Some(line.text.trim().to_string());
                }
                push_line(&mut task.log, line.clone());
            }
        }
        for line in lines {
            self.emit(TaskEvent::Output(line));
        }
    }

    fn finish(&self, id: u64, outcome: Result<ExitStatus, String>) {
        let info = {
            let mut state = self.lock();
            let Some(task) = state.tasks.get_mut(&id) else { return };
            task.stdin = None;
            // Closing the process tree stops anything the script left running.
            task.tree = None;
            task.info.finished_at = Some(now_ms());
            match &outcome {
                Ok(status) => {
                    task.info.exit_code = status.code();
                    task.info.status = if status.success() {
                        TaskStatus::Succeeded
                    } else if task.info.cancel_requested {
                        TaskStatus::Cancelled
                    } else {
                        TaskStatus::Failed
                    };
                }
                Err(error) => {
                    task.info.error = Some(error.clone());
                    task.info.status = TaskStatus::Failed;
                }
            }
            let info = task.info.clone();
            if state.running_queued_task == Some(id) {
                state.running_queued_task = None;
            }
            info
        };
        self.emit(TaskEvent::Update(info));
        self.pump();
    }

    /// First request: ask the script to stop, and stop it after the grace period. Second request,
    /// or a script that cannot be asked: stop it and everything it started now. A running upload is
    /// not stopped on request (see `refuse_stop`); quitting the app still stops it.
    pub fn cancel(&self, id: u64) -> Result<(), String> {
        self.stop(id, false)
    }

    fn stop(&self, id: u64, quitting: bool) -> Result<(), String> {
        let mut state = self.lock();
        let task = state.tasks.get_mut(&id).ok_or_else(|| format!("No task {id}"))?;
        if let Some(reason) = refuse_stop(task.info.kind, task.info.status).filter(|_| !quitting) {
            return Err(reason.into());
        }
        match task.info.status {
            TaskStatus::Queued => {
                task.info.status = TaskStatus::Cancelled;
                task.info.cancel_requested = true;
                task.info.finished_at = Some(now_ms());
                let info = task.info.clone();
                state.queue.retain(|queued| *queued != id);
                drop(state);
                self.emit(TaskEvent::Update(info));
            }
            TaskStatus::Running => {
                let asked = !task.info.cancel_requested
                    && task.stdin.as_mut().is_some_and(|stdin| stdin.write_all(b"cancel\n").and_then(|()| stdin.flush()).is_ok());
                task.info.cancel_requested = true;
                if asked {
                    let manager = self.clone();
                    let after = self.shared.force_after;
                    thread::spawn(move || {
                        thread::sleep(after);
                        manager.force_stop(id);
                    });
                } else if let Some(tree) = &task.tree {
                    tree.kill();
                    task.info.force_stopped = true;
                }
                let info = task.info.clone();
                drop(state);
                self.emit(TaskEvent::Update(info));
            }
            _ => {}
        }
        Ok(())
    }

    fn force_stop(&self, id: u64) {
        let info = {
            let mut state = self.lock();
            let Some(task) = state.tasks.get_mut(&id) else { return };
            if task.info.status != TaskStatus::Running {
                return;
            }
            if let Some(tree) = &task.tree {
                tree.kill();
            }
            task.info.force_stopped = true;
            task.info.clone()
        };
        self.emit(TaskEvent::Update(info));
    }

    pub fn list(&self) -> Vec<TaskInfo> {
        let state = self.lock();
        state.order.iter().filter_map(|id| state.tasks.get(id)).map(|t| t.info.clone()).collect()
    }

    pub fn log(&self, id: u64) -> Result<Vec<OutputLine>, String> {
        let state = self.lock();
        let task = state.tasks.get(&id).ok_or_else(|| format!("No task {id}"))?;
        Ok(task.log.iter().cloned().collect())
    }

    /// Tasks running or waiting.
    pub fn active_count(&self) -> usize {
        self.lock().tasks.values().filter(|t| !t.info.status.is_done()).count()
    }

    pub fn is_quitting(&self) -> bool {
        self.lock().quitting
    }

    /// Stops accepting work, cancels everything, and waits for running scripts to stop (forcing
    /// them after the grace period). Returns once nothing runs.
    pub fn shut_down(&self) {
        let ids: Vec<u64> = {
            let mut state = self.lock();
            state.quitting = true;
            state.tasks.values().filter(|t| !t.info.status.is_done()).map(|t| t.info.id).collect()
        };
        for id in ids {
            let _ = self.stop(id, true);
        }
        let deadline = Instant::now() + self.shared.force_after + Duration::from_secs(5);
        while Instant::now() < deadline {
            let running = self.lock().tasks.values().any(|t| t.info.status == TaskStatus::Running);
            if !running {
                return;
            }
            thread::sleep(Duration::from_millis(100));
        }
    }
}

/// Why a task may not be stopped on request. An upload in progress may already have reached
/// YouTube: stopped before it records the video id in short.json, it would leave a video the engine
/// does not know about, and pressing Upload again would make a second copy.
fn refuse_stop(kind: &str, status: TaskStatus) -> Option<&'static str> {
    (kind == "youtube-upload" && status == TaskStatus::Running)
        .then_some("An upload can't be stopped once it has started: YouTube may already have the video. It finishes on its own.")
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    use std::path::PathBuf;

    fn shorts() -> tempfile::TempDir {
        let dir = tempfile::tempdir().unwrap();
        let s = dir.path().join("S0006-south-8-doors");
        fs::create_dir_all(s.join("output/jobs")).unwrap();
        fs::create_dir_all(s.join("previews")).unwrap();
        fs::write(s.join("output/final-v001.mp4"), "x").unwrap();
        fs::write(s.join("previews/preview.mp4"), "x").unwrap();
        fs::write(s.join("output/jobs/R20261214-071708-yqrk.json"), "{}").unwrap();
        dir
    }

    fn flags(pairs: &[(&str, &str)]) -> Vec<(String, String)> {
        pairs.iter().map(|(n, v)| (n.to_string(), v.to_string())).collect()
    }

    fn render(folder: &str) -> TaskSpec {
        TaskSpec::Render { folder: folder.into(), preset: Preset::Standard, retry: None }
    }

    #[test]
    fn plans_engine_commands() {
        let dir = shorts();
        let d = dir.path();
        let p = plan(&render("S0006-south-8-doors"), d).unwrap();
        assert_eq!((p.script, p.lane), ("scripts/render.ts", Lane::Queue));
        assert_eq!(p.args, ["shorts/S0006-south-8-doors", "--preset=standard"]);

        let retry = TaskSpec::Render {
            folder: "S0006-south-8-doors".into(),
            preset: Preset::Preview,
            retry: Some("R20261214-071708-yqrk".into()),
        };
        assert_eq!(plan(&retry, d).unwrap().args, ["shorts/S0006-south-8-doors", "--retry=R20261214-071708-yqrk"]);

        let qa = TaskSpec::Qa { folder: "S0006-south-8-doors".into(), render: Some("output/final-v001.mp4".into()) };
        assert_eq!(plan(&qa, d).unwrap().args, ["shorts/S0006-south-8-doors", "--render=output/final-v001.mp4"]);

        let still = TaskSpec::Still { folder: "S0006-south-8-doors".into(), frames: vec![0, 450], scale: 1.0, safe_area: true };
        assert_eq!(
            plan(&still, d).unwrap().args,
            ["shorts/S0006-south-8-doors", "--frames=0,450", "--scale=1", "--safe-area"]
        );

        let approve = TaskSpec::Approve {
            folder: "S0006-south-8-doors".into(),
            render: "output/final-v001.mp4".into(),
            note: "  Creator, 2026-12-14, in the app: \"upload it\"  ".into(),
        };
        let p = plan(&approve, d).unwrap();
        assert_eq!(p.args[1], "--note=Creator, 2026-12-14, in the app: \"upload it\"");
        assert_eq!(p.args[2], "--render=output/final-v001.mp4");

        let check = plan(&TaskSpec::YoutubeCheck { folder: "S0006-south-8-doors".into() }, d).unwrap();
        assert_eq!((check.args[0].as_str(), check.lane), ("check", Lane::Immediate));
        assert_eq!(plan(&TaskSpec::Doctor, d).unwrap().lane, Lane::Immediate);

        let make = TaskSpec::MakeShort {
            flags: flags(&[("id", "S0007"), ("slug", "west-8"), ("title", "-West wins?"), ("generator", "states-race")]),
        };
        let p = plan(&make, d).unwrap();
        assert_eq!(p.folder.as_deref(), Some("S0007-west-8"));
        assert_eq!(p.args, ["--id=S0007", "--slug=west-8", "--title=-West wins?", "--generator=states-race"]);
    }

    #[test]
    fn refuses_bad_requests() {
        let dir = shorts();
        let d = dir.path();
        let err = |spec: TaskSpec| plan(&spec, d).unwrap_err();
        assert!(err(render("S0006-../../x")).contains("not a Short folder"));
        assert!(err(render("S0009-missing")).contains("does not exist"));
        assert!(err(TaskSpec::Qa { folder: "S0006-south-8-doors".into(), render: Some("short.json".into()) })
            .contains("not a render"));
        assert!(err(TaskSpec::Approve {
            folder: "S0006-south-8-doors".into(),
            render: "previews/preview.mp4".into(),
            note: "Creator said yes, upload".into()
        })
        .contains("final render"));
        assert!(err(TaskSpec::Approve {
            folder: "S0006-south-8-doors".into(),
            render: "output/final-v001.mp4".into(),
            note: " ok ".into()
        })
        .contains("at least 10"));
        assert!(err(TaskSpec::Still { folder: "S0006-south-8-doors".into(), frames: vec![], scale: 1.0, safe_area: false })
            .contains("between 1 and 12"));
        assert!(err(TaskSpec::Render {
            folder: "S0006-south-8-doors".into(),
            preset: Preset::Preview,
            retry: Some("R20261214-000000-none".into())
        })
        .contains("no render job"));
        let make = |pairs: &[(&str, &str)]| err(TaskSpec::MakeShort { flags: flags(pairs) });
        assert!(make(&[("id", "S0007"), ("slug", "x"), ("title", "t"), ("force", "1")]).contains("no --force"));
        assert!(make(&[("id", "S0006"), ("slug", "again"), ("title", "t")]).contains("already used"));
        assert!(make(&[("id", "S07"), ("slug", "x"), ("title", "t")]).contains("not a Short id"));
        assert!(make(&[("id", "S0007"), ("slug", "Bad Slug"), ("title", "t")]).contains("not a slug"));
        assert!(make(&[("id", "S0007"), ("slug", "x"), ("title", "  ")]).contains("working title"));
        assert!(make(&[("id", "S0007"), ("id", "S0008"), ("slug", "x"), ("title", "t")]).contains("twice"));
        assert!(make(&[("id", "S0007"), ("slug", "x"), ("title", "a\0b")]).contains("NUL"));
    }

    fn split(chunks: &[&str]) -> Vec<Segment> {
        let mut splitter = LineSplitter::default();
        let mut out = Vec::new();
        for chunk in chunks {
            splitter.feed(chunk.as_bytes(), &mut out);
        }
        splitter.finish(&mut out);
        out
    }

    fn seg(text: &str, replace: bool, live: bool) -> Segment {
        Segment { text: text.into(), replace, live }
    }

    #[test]
    fn splits_lines_and_progress() {
        assert_eq!(split(&["a\nb\r\n", "c"]), [seg("a", false, false), seg("b", false, false), seg("c", false, false)]);
        // The render's counter: "\r  n/900 ..." redrawn in place, then a line end.
        let out = split(&["start\n\r  1/900 rendered   ", "\r  450/900 ren", "dered   \r  900/900 rendered   \n", "done\n"]);
        let mut log = VecDeque::new();
        for s in out {
            push_line(&mut log, OutputLine { id: 1, stream: "out", text: s.text, replace: s.replace, live: s.live });
        }
        let texts: Vec<(&str, bool)> = log.iter().map(|l| (l.text.as_str(), l.live)).collect();
        assert_eq!(texts, [("start", false), ("  900/900 rendered", false), ("done", false)]);
    }

    #[test]
    fn strips_colour_codes() {
        assert_eq!(split(&["\u{1b}[32mok\u{1b}[0m  \n"]), [seg("ok", false, false)]);
    }

    fn node() -> PathBuf {
        let exe = if cfg!(windows) { "node.exe" } else { "node" };
        std::env::split_paths(&std::env::var_os("PATH").unwrap())
            .map(|d| d.join(exe))
            .find(|p| p.is_file())
            .expect("node on PATH")
    }

    /// An engine folder whose doctor.ts and make-short.ts are the given scripts.
    fn engine(doctor: &str, make_short: &str) -> (tempfile::TempDir, TaskManager, Arc<Mutex<Vec<String>>>) {
        let dir = tempfile::tempdir().unwrap();
        fs::create_dir_all(dir.path().join("scripts")).unwrap();
        fs::create_dir_all(dir.path().join("shorts/S0001-a")).unwrap();
        fs::write(dir.path().join("scripts/doctor.ts"), doctor).unwrap();
        fs::write(dir.path().join("scripts/make-short.ts"), make_short).unwrap();
        let manager =
            TaskManager::new(Ok(Engine { root: dir.path().to_path_buf(), node: node() }), Duration::from_millis(1500));
        let events = Arc::new(Mutex::new(Vec::new()));
        let sink = events.clone();
        manager.set_emitter(Arc::new(move |event| {
            let text = match event {
                TaskEvent::Update(info) => format!("{} {:?}", info.id, info.status),
                TaskEvent::Output(line) => format!("{} > {}", line.id, line.text),
            };
            sink.lock().unwrap().push(text);
        }));
        (dir, manager, events)
    }

    fn wait_done(manager: &TaskManager, id: u64) -> TaskInfo {
        let deadline = Instant::now() + Duration::from_secs(90);
        loop {
            let info = manager.list().into_iter().find(|t| t.id == id).unwrap();
            if info.status.is_done() {
                return info;
            }
            assert!(Instant::now() < deadline, "task {id} did not finish");
            thread::sleep(Duration::from_millis(50));
        }
    }

    #[test]
    fn runs_a_script_and_keeps_its_output() {
        let (_dir, manager, _events) = engine(
            r#"console.log("ok  node"); process.stdout.write("\r  1/2 rendered"); process.stdout.write("\r  2/2 rendered\n"); console.error("a warning"); process.exitCode = 1;"#,
            "",
        );
        let id = manager.submit(&TaskSpec::Doctor).unwrap().id;
        let info = wait_done(&manager, id);
        assert_eq!((info.status, info.exit_code), (TaskStatus::Failed, Some(1)));
        let log: Vec<String> = manager.log(id).unwrap().into_iter().map(|l| format!("{} {}", l.stream, l.text)).collect();
        assert!(log.contains(&"out ok  node".to_string()), "{log:?}");
        assert!(log.contains(&"out   2/2 rendered".to_string()), "{log:?}");
        assert!(!log.contains(&"out   1/2 rendered".to_string()), "{log:?}");
        assert!(log.contains(&"err a warning".to_string()), "{log:?}");
    }

    #[test]
    fn cancels_through_stdin_then_by_force() {
        // Like the engine's parent-cancel: a "cancel" line ends the script with 130.
        let polite = r#"process.stdin.on("data", (d) => { if (String(d).includes("cancel")) process.exit(130); });
                        console.log("ready"); setInterval(() => {}, 1000);"#;
        let (_dir, manager, events) = engine(polite, "");
        let id = manager.submit(&TaskSpec::Doctor).unwrap().id;
        while !events.lock().unwrap().iter().any(|e| e.ends_with("> ready")) {
            thread::sleep(Duration::from_millis(50));
        }
        manager.cancel(id).unwrap();
        let info = wait_done(&manager, id);
        assert_eq!((info.status, info.force_stopped), (TaskStatus::Cancelled, false));

        // A script that ignores the request is stopped after the grace period.
        let stubborn = r#"console.log("ready"); setInterval(() => {}, 1000);"#;
        let (_dir, manager, events) = engine(stubborn, "");
        let id = manager.submit(&TaskSpec::Doctor).unwrap().id;
        while !events.lock().unwrap().iter().any(|e| e.ends_with("> ready")) {
            thread::sleep(Duration::from_millis(50));
        }
        manager.cancel(id).unwrap();
        let info = wait_done(&manager, id);
        assert_eq!((info.status, info.force_stopped), (TaskStatus::Cancelled, true));
    }

    #[test]
    fn a_running_upload_is_not_stopped_on_request() {
        assert!(refuse_stop("youtube-upload", TaskStatus::Running).is_some());
        assert!(refuse_stop("youtube-upload", TaskStatus::Queued).is_none());
        assert!(refuse_stop("render", TaskStatus::Running).is_none());
    }

    #[test]
    fn queued_tasks_run_one_at_a_time() {
        let (_dir, manager, _events) = engine("", r#"await new Promise((r) => setTimeout(r, 400)); console.log("generated");"#);
        let first = manager.submit(&TaskSpec::Regenerate { folder: "S0001-a".into(), force: false }).unwrap();
        let second = manager.submit(&TaskSpec::Regenerate { folder: "S0001-a".into(), force: true }).unwrap();
        assert_eq!(second.status, TaskStatus::Queued);
        let third = manager.submit(&TaskSpec::Regenerate { folder: "S0001-a".into(), force: false }).unwrap();
        manager.cancel(third.id).unwrap();
        let (a, b) = (wait_done(&manager, first.id), wait_done(&manager, second.id));
        assert_eq!((a.status, b.status), (TaskStatus::Succeeded, TaskStatus::Succeeded));
        assert!(b.started_at.unwrap() >= a.finished_at.unwrap());
        assert_eq!(wait_done(&manager, third.id).status, TaskStatus::Cancelled);
        assert!(manager.log(third.id).unwrap().is_empty());
        assert_eq!(manager.active_count(), 0);
    }
}
