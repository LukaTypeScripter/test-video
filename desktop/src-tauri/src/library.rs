//! Reads Short folders as the engine writes them. JSON is passed through untouched: the UI checks it
//! against the engine's own Zod contracts, so the types have one source of truth.
//!
//! shorts/S0006-south-8-doors/
//!   short.json  upload.json
//!   generated/result.json  generated/engine.log
//!   previews/preview.mp4   previews/stills/frame-00000.png
//!   output/final-v001.mp4  output/cover.jpg  output/jobs/R20261214-071708-yqrk.json
//!   qa/final-v001.qa.json  qa/final-v001.qa.md

use serde::Serialize;
use serde_json::Value;
use std::fs;
use std::path::{Component, Path, PathBuf};
use std::time::UNIX_EPOCH;

/// The newest render job records returned per Short.
const MAX_JOBS: usize = 40;
/// Text files are returned from their end, at most this much.
const MAX_TEXT_BYTES: usize = 512 * 1024;

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct FileRef {
    /// Relative to the Short's folder, with forward slashes, as the engine records it.
    pub rel: String,
    pub path: String,
    pub size_bytes: u64,
    pub modified_ms: u64,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Render {
    #[serde(flatten)]
    pub file: FileRef,
    /// "preview" (previews/preview.mp4) or "final" (output/final-vNNN.mp4).
    pub kind: &'static str,
    pub version: Option<u32>,
    pub qa: Option<Value>,
    pub qa_error: Option<String>,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct ShortEntry {
    pub folder: String,
    pub dir: String,
    pub short: Option<Value>,
    pub short_error: Option<String>,
    pub result: Option<Value>,
    pub result_error: Option<String>,
    pub upload: Option<Value>,
    pub upload_error: Option<String>,
    /// Finals, newest first, then the preview.
    pub renders: Vec<Render>,
    pub stills: Vec<FileRef>,
    pub cover: Option<FileRef>,
    /// Render job records, newest first.
    pub jobs: Vec<Value>,
    pub has_engine_log: bool,
}

/// `S` and four digits, as in S0006.
pub fn is_short_id(id: &str) -> bool {
    let b = id.as_bytes();
    b.len() == 5 && b[0] == b'S' && b[1..].iter().all(u8::is_ascii_digit)
}

/// Lowercase words of letters and digits joined by single dashes.
pub fn is_slug(slug: &str) -> bool {
    !slug.is_empty()
        && slug
            .split('-')
            .all(|word| !word.is_empty() && word.bytes().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit()))
}

/// A Short folder name: `<id>-<slug>`.
pub fn is_short_folder(name: &str) -> bool {
    name.len() > 6 && is_short_id(&name[..5]) && name.as_bytes()[5] == b'-' && is_slug(&name[6..])
}

/// The folder of an existing Short, from its name. Refuses anything that is not a plain Short name.
pub fn short_dir(shorts_dir: &Path, folder: &str) -> Result<PathBuf, String> {
    if !is_short_folder(folder) {
        return Err(format!("\"{folder}\" is not a Short folder name"));
    }
    let dir = shorts_dir.join(folder);
    if !dir.is_dir() {
        return Err(format!("shorts/{folder} does not exist"));
    }
    Ok(dir)
}

/// `R20261214-071708-yqrk`: a render job id.
pub fn is_job_id(id: &str) -> bool {
    let b = id.as_bytes();
    b.len() == 21
        && b[0] == b'R'
        && b[1..9].iter().all(u8::is_ascii_digit)
        && b[9] == b'-'
        && b[10..16].iter().all(u8::is_ascii_digit)
        && b[16] == b'-'
        && b[17..].iter().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit())
}

/// The version of `output/final-vNNN.mp4`, or None for any other name.
pub fn final_version(name: &str) -> Option<u32> {
    let digits = name.strip_prefix("final-v")?.strip_suffix(".mp4")?;
    (digits.len() == 3 && digits.bytes().all(|c| c.is_ascii_digit())).then(|| digits.parse().ok())?
}

/// A render path the engine accepts for QA and approval: the preview or a numbered final.
pub fn is_render_rel(rel: &str) -> bool {
    rel == "previews/preview.mp4" || rel.strip_prefix("output/").is_some_and(|name| final_version(name).is_some())
}

pub fn list(shorts_dir: &Path) -> Result<Vec<ShortEntry>, String> {
    if !shorts_dir.is_dir() {
        return Ok(Vec::new());
    }
    let entries = fs::read_dir(shorts_dir).map_err(|e| format!("Could not read {}: {e}", shorts_dir.display()))?;
    let mut names: Vec<String> = entries
        .filter_map(Result::ok)
        .filter(|entry| entry.path().is_dir())
        .filter_map(|entry| entry.file_name().into_string().ok())
        .filter(|name| is_short_folder(name))
        .collect();
    names.sort_unstable_by(|a, b| b.cmp(a));
    Ok(names.iter().map(|name| read_short(&shorts_dir.join(name), name)).collect())
}

pub fn get(shorts_dir: &Path, folder: &str) -> Result<ShortEntry, String> {
    let dir = short_dir(shorts_dir, folder)?;
    Ok(read_short(&dir, folder))
}

fn read_short(dir: &Path, folder: &str) -> ShortEntry {
    let (short, short_error) = read_json(&dir.join("short.json"));
    let (result, result_error) = read_json(&dir.join("generated").join("result.json"));
    let (upload, upload_error) = read_json(&dir.join("upload.json"));
    ShortEntry {
        folder: folder.to_string(),
        dir: dir.display().to_string(),
        short,
        short_error: short_error.or_else(|| (!dir.join("short.json").is_file()).then(|| "short.json is missing".into())),
        result,
        result_error,
        upload,
        upload_error,
        renders: renders(dir),
        stills: files_in(dir, "previews/stills", |name| name.ends_with(".png")),
        cover: file_ref(dir, "output/cover.jpg"),
        jobs: jobs(dir),
        has_engine_log: dir.join("generated").join("engine.log").is_file(),
    }
}

/// (value, error): both None when the file does not exist.
fn read_json(path: &Path) -> (Option<Value>, Option<String>) {
    match fs::read_to_string(path) {
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => (None, None),
        Err(e) => (None, Some(format!("Could not read {}: {e}", file_name(path)))),
        Ok(text) => match serde_json::from_str(&text) {
            Ok(value) => (Some(value), None),
            Err(e) => (None, Some(format!("{} is not valid JSON: {e}", file_name(path)))),
        },
    }
}

fn file_name(path: &Path) -> String {
    path.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default()
}

fn file_ref(dir: &Path, rel: &str) -> Option<FileRef> {
    let path = dir.join(rel);
    let meta = fs::metadata(&path).ok().filter(fs::Metadata::is_file)?;
    let modified_ms = meta
        .modified()
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map_or(0, |d| d.as_millis() as u64);
    Some(FileRef { rel: rel.to_string(), path: path.display().to_string(), size_bytes: meta.len(), modified_ms })
}

fn files_in(dir: &Path, rel_dir: &str, keep: impl Fn(&str) -> bool) -> Vec<FileRef> {
    let Ok(entries) = fs::read_dir(dir.join(rel_dir)) else { return Vec::new() };
    let mut names: Vec<String> = entries
        .filter_map(Result::ok)
        .filter_map(|entry| entry.file_name().into_string().ok())
        .filter(|name| keep(name))
        .collect();
    names.sort_unstable();
    names.iter().filter_map(|name| file_ref(dir, &format!("{rel_dir}/{name}"))).collect()
}

fn renders(dir: &Path) -> Vec<Render> {
    let mut finals: Vec<(u32, String)> = fs::read_dir(dir.join("output"))
        .map(|entries| {
            entries
                .filter_map(Result::ok)
                .filter_map(|entry| entry.file_name().into_string().ok())
                .filter_map(|name| final_version(&name).map(|v| (v, name)))
                .collect()
        })
        .unwrap_or_default();
    finals.sort_unstable_by_key(|(version, _)| std::cmp::Reverse(*version));
    let mut list: Vec<Render> = finals
        .into_iter()
        .filter_map(|(version, name)| render(dir, &format!("output/{name}"), "final", Some(version)))
        .collect();
    list.extend(render(dir, "previews/preview.mp4", "preview", None));
    list
}

fn render(dir: &Path, rel: &str, kind: &'static str, version: Option<u32>) -> Option<Render> {
    let file = file_ref(dir, rel)?;
    let stem = rel.rsplit('/').next().unwrap_or(rel).trim_end_matches(".mp4");
    let (qa, qa_error) = read_json(&dir.join("qa").join(format!("{stem}.qa.json")));
    Some(Render { file, kind, version, qa, qa_error })
}

fn jobs(dir: &Path) -> Vec<Value> {
    let jobs_dir = dir.join("output").join("jobs");
    let Ok(entries) = fs::read_dir(&jobs_dir) else { return Vec::new() };
    let mut ids: Vec<String> = entries
        .filter_map(Result::ok)
        .filter_map(|entry| entry.file_name().into_string().ok())
        .filter_map(|name| name.strip_suffix(".json").map(str::to_string))
        .filter(|id| is_job_id(id))
        .collect();
    ids.sort_unstable_by(|a, b| b.cmp(a));
    ids.truncate(MAX_JOBS);
    ids.iter().filter_map(|id| read_json(&jobs_dir.join(format!("{id}.json"))).0).collect()
}

/// A path inside a Short's folder, from a relative path the UI sent. Refuses `..`, roots and drives.
fn inside(dir: &Path, rel: &str) -> Result<PathBuf, String> {
    let rel_path = Path::new(rel);
    let plain = |c: Component| matches!(c, Component::Normal(name) if !is_device_name(&name.to_string_lossy()));
    if rel.is_empty() || !rel_path.components().all(plain) {
        return Err(format!("\"{rel}\" is not a path inside the Short's folder"));
    }
    Ok(dir.join(rel_path))
}

/// CON, NUL, COM1 and the like name devices on Windows, with any extension.
fn is_device_name(name: &str) -> bool {
    let stem = name.split('.').next().unwrap_or("").trim_end().to_ascii_uppercase();
    matches!(stem.as_str(), "CON" | "PRN" | "AUX" | "NUL")
        || ((stem.starts_with("COM") || stem.starts_with("LPT")) && matches!(stem.as_bytes().get(3..), Some([b'1'..=b'9'])))
}

/// A log or report inside a Short's folder, from its end when it is long.
pub fn read_text(shorts_dir: &Path, folder: &str, rel: &str) -> Result<String, String> {
    let dir = short_dir(shorts_dir, folder)?;
    if !(rel.ends_with(".log") || rel.ends_with(".md")) {
        return Err("Only .log and .md files can be opened here".into());
    }
    let path = inside(&dir, rel)?;
    let bytes = fs::read(&path).map_err(|e| format!("Could not read {rel}: {e}"))?;
    let start = bytes.len().saturating_sub(MAX_TEXT_BYTES);
    let mut text = String::from_utf8_lossy(&bytes[start..]).into_owned();
    if start > 0 {
        text.insert_str(0, &format!("[showing the last {} KB]\n", MAX_TEXT_BYTES / 1024));
    }
    Ok(text)
}

/// The path to show in Explorer: the Short's folder or a file inside it.
pub fn reveal_path(shorts_dir: &Path, folder: &str, rel: Option<&str>) -> Result<PathBuf, String> {
    let dir = short_dir(shorts_dir, folder)?;
    match rel {
        None => Ok(dir),
        Some(rel) => {
            let path = inside(&dir, rel)?;
            if path.exists() {
                Ok(path)
            } else {
                Err(format!("{rel} does not exist"))
            }
        }
    }
}

/// Writes upload.json the way the engine writes JSON: two-space indent, a final newline, and a
/// temporary file renamed into place so a reader never sees half a file. The UI has already
/// checked the value against the engine's UploadMetadata contract; the uploader checks it again.
pub fn write_upload(shorts_dir: &Path, folder: &str, metadata: &Value) -> Result<(), String> {
    let dir = short_dir(shorts_dir, folder)?;
    if !metadata.is_object() {
        return Err("upload.json must be a JSON object".into());
    }
    let mut text = serde_json::to_string_pretty(metadata).map_err(|e| e.to_string())?;
    text.push('\n');
    let file = dir.join("upload.json");
    let temp = dir.join(format!("upload.json.{}.tmp", std::process::id()));
    fs::write(&temp, text).map_err(|e| format!("Could not write upload.json: {e}"))?;
    fs::rename(&temp, &file).map_err(|e| {
        let _ = fs::remove_file(&temp);
        format!("Could not replace upload.json: {e}")
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn write(dir: &Path, rel: &str, text: &str) {
        let path = dir.join(rel);
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        fs::write(path, text).unwrap();
    }

    fn sample() -> tempfile::TempDir {
        let shorts = tempfile::tempdir().unwrap();
        let s = shorts.path().join("S0006-south-8-doors");
        write(&s, "short.json", r#"{"id":"S0006","status":"uploaded"}"#);
        write(&s, "upload.json", r#"{"title":"T"}"#);
        write(&s, "generated/result.json", r#"{"fps":30}"#);
        write(&s, "generated/engine.log", "line\n");
        write(&s, "previews/preview.mp4", "p");
        write(&s, "previews/stills/frame-00030.png", "b");
        write(&s, "previews/stills/frame-00000.png", "a");
        write(&s, "previews/stills/notes.txt", "x");
        write(&s, "output/final-v001.mp4", "f1");
        write(&s, "output/final-v002.mp4", "f2");
        write(&s, "output/final-v2.mp4", "odd name");
        write(&s, "output/cover.jpg", "c");
        write(&s, "output/jobs/R20261214-071613-9i2n.json", r#"{"jobId":"R20261214-071613-9i2n"}"#);
        write(&s, "output/jobs/R20261214-071708-yqrk.json", r#"{"jobId":"R20261214-071708-yqrk"}"#);
        write(&s, "output/jobs/R20261214-071708-yqrk.probe.media.json", "{}");
        write(&s, "qa/final-v002.qa.json", r#"{"verdict":"pass"}"#);
        write(&s, "qa/preview.qa.json", "{not json");
        let broken = shorts.path().join("S0007-broken");
        write(&broken, "short.json", "{");
        fs::create_dir_all(shorts.path().join("notes")).unwrap();
        fs::create_dir_all(shorts.path().join("S0008-no-short-json")).unwrap();
        shorts
    }

    #[test]
    fn names() {
        assert!(is_short_folder("S0006-south-8-doors"));
        assert!(!is_short_folder("S006-south"));
        assert!(!is_short_folder("S0006-South"));
        assert!(!is_short_folder("S0006--x"));
        assert!(!is_short_folder("S0006-x/.."));
        assert!(!is_short_folder("S0006-"));
        assert!(is_job_id("R20261214-071708-yqrk"));
        assert!(!is_job_id("R20261214-071708-yqrk.probe.media"));
        assert_eq!(final_version("final-v012.mp4"), Some(12));
        assert_eq!(final_version("final-v2.mp4"), None);
        assert!(is_render_rel("output/final-v001.mp4"));
        assert!(is_render_rel("previews/preview.mp4"));
        assert!(!is_render_rel("output/../short.json"));
    }

    #[test]
    fn lists_shorts_newest_first_with_their_files() {
        let shorts = sample();
        let list = list(shorts.path()).unwrap();
        let folders: Vec<&str> = list.iter().map(|s| s.folder.as_str()).collect();
        assert_eq!(folders, ["S0008-no-short-json", "S0007-broken", "S0006-south-8-doors"]);

        let s = &list[2];
        assert_eq!(s.short.as_ref().unwrap()["status"], "uploaded");
        assert_eq!(s.upload.as_ref().unwrap()["title"], "T");
        assert!(s.has_engine_log);
        let renders: Vec<&str> = s.renders.iter().map(|r| r.file.rel.as_str()).collect();
        assert_eq!(renders, ["output/final-v002.mp4", "output/final-v001.mp4", "previews/preview.mp4"]);
        assert_eq!(s.renders[0].version, Some(2));
        assert_eq!(s.renders[0].qa.as_ref().unwrap()["verdict"], "pass");
        assert!(s.renders[1].qa.is_none() && s.renders[1].qa_error.is_none());
        assert!(s.renders[2].qa_error.as_ref().unwrap().contains("not valid JSON"));
        let stills: Vec<&str> = s.stills.iter().map(|f| f.rel.as_str()).collect();
        assert_eq!(stills, ["previews/stills/frame-00000.png", "previews/stills/frame-00030.png"]);
        assert_eq!(s.cover.as_ref().unwrap().size_bytes, 1);
        let jobs: Vec<&str> = s.jobs.iter().map(|j| j["jobId"].as_str().unwrap()).collect();
        assert_eq!(jobs, ["R20261214-071708-yqrk", "R20261214-071613-9i2n"]);

        assert!(list[1].short_error.as_ref().unwrap().contains("not valid JSON"));
        assert_eq!(list[0].short_error.as_deref(), Some("short.json is missing"));
    }

    #[test]
    fn refuses_paths_outside_a_short() {
        let shorts = sample();
        assert!(get(shorts.path(), "..").is_err());
        assert!(get(shorts.path(), "S0009-missing").unwrap_err().contains("does not exist"));
        assert!(read_text(shorts.path(), "S0006-south-8-doors", "../S0007-broken/x.log").is_err());
        assert!(read_text(shorts.path(), "S0006-south-8-doors", "short.json").is_err());
        assert!(read_text(shorts.path(), "S0006-south-8-doors", "generated/con.log").is_err());
        assert!(read_text(shorts.path(), "S0006-south-8-doors", "Com1.md").is_err());
        assert!(is_device_name("lpt9.log") && !is_device_name("console.log") && !is_device_name("com10.log"));
        assert_eq!(read_text(shorts.path(), "S0006-south-8-doors", "generated/engine.log").unwrap(), "line\n");
        assert!(reveal_path(shorts.path(), "S0006-south-8-doors", Some("C:/Windows")).is_err());
    }

    #[test]
    fn writes_upload_json_like_the_engine() {
        let shorts = sample();
        let value = json!({ "title": "Which state wins? 🏁", "tags": ["a", "b"], "madeForKids": false });
        write_upload(shorts.path(), "S0006-south-8-doors", &value).unwrap();
        let text = fs::read_to_string(shorts.path().join("S0006-south-8-doors/upload.json")).unwrap();
        assert_eq!(
            text,
            "{\n  \"title\": \"Which state wins? 🏁\",\n  \"tags\": [\n    \"a\",\n    \"b\"\n  ],\n  \"madeForKids\": false\n}\n"
        );
        assert!(write_upload(shorts.path(), "S0006-south-8-doors", &json!([1])).is_err());
        let leftovers = fs::read_dir(shorts.path().join("S0006-south-8-doors"))
            .unwrap()
            .filter(|e| e.as_ref().unwrap().file_name().to_string_lossy().ends_with(".tmp"))
            .count();
        assert_eq!(leftovers, 0);
    }
}
