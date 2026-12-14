# Invisible Layer Studio

The desktop app for the engine's Shorts workflow, built with Tauri 2 and React. It runs the engine's
own scripts (`scripts/*.ts`) and reads the files they write. It keeps no database of its own: each
Short is still its folder in `shorts/`, and anything the CLI can do still works alongside the app.

## Run it

You need, besides the engine set up as for the CLI (`npm run doctor` passes):

- Node 24 on PATH (or `INVISIBLE_LAYER_NODE` pointing at node.exe)
- Rust 1.92 or newer, with the MSVC toolchain: Visual Studio Build Tools with "Desktop development
  with C++" (Tauri's [Windows prerequisites](https://v2.tauri.app/start/prerequisites/#windows))
- WebView2, which Windows 11 already has

The app is its own package. Install its dependencies once:

```sh
cd desktop && npm install
```

Then, from the repository root:

```sh
npm run desktop          # dev: Vite on localhost:1420 plus the Rust shell, hot reload
npm run desktop:build    # the Windows installer (NSIS), in desktop/src-tauri/target/release/bundle/nsis/
```

Or from `desktop/`: `npm run app` and `npm run app:build`. The first build compiles the Rust side
(about 3 minutes); later ones take seconds. The Cargo cache and the build output stay inside the
repository (`.cache/cargo`, `desktop/src-tauri/target`), on whatever drive it is on.

## Where it finds the engine

The app drives the repository it was built from. To point an installed copy at another checkout,
set `INVISIBLE_LAYER_ENGINE` to the folder that holds `package.json` and `scripts/`. The System
screen shows which engine and Node the app uses, and runs the doctor.

## What it does

| Screen | Engine work |
|---|---|
| Shorts | Lists `shorts/*`, checks every file against the domain contracts, and shows each Short's station line: generated, preview, final, QA, approved, uploaded |
| New Short | `make-short` with the generator's own options, checked by `GeneratorSpec` before it runs |
| Review | Plays the real render (loop on, frame stepping, MM:SS:FF timecode, Shorts safe-area overlay), renders a preview or final, and takes stills at the playhead |
| QA | Runs `qa` on a render and shows the report by group |
| Renders | Job records from `output/jobs/`, their logs, and retry of a failed or cancelled job |
| Publish | Edits `upload.json` (checked by `UploadMetadata`), records the creator's approval with their own words, runs the uploader's check, renders the cover, and uploads as Private after a second confirmation |
| Tasks | Every script the app ran, with live output, cancel, and stop |
| System | Engine paths, Node version, and the doctor |

Renders, QA, stills, generator runs, approvals and uploads run one at a time, in order. The doctor
and the upload check start at once.

## Cancelling

Cancel writes `cancel` to the script's stdin (the script runs with `INVISIBLE_LAYER_CANCEL_STDIN=1`;
see `scripts/lib/parent-cancel.ts`). A render stops Remotion and records its job as cancelled.
A script that has not stopped after 20 seconds is ended, together with everything it started
(each task runs in a Windows job object). A second cancel ends it at once. Closing the window while
work runs asks first.

A running upload has no Cancel: YouTube may already hold the video, and a script stopped before it
records the video id in `short.json` would leave a copy the engine does not know about. A queued
upload can still be removed, and quitting warns before it stops one.

## The gates

The app never approves or uploads on its own. Approval takes the creator's words and records them
as the approve script would. Upload stays disabled until every check the uploader runs passes, and
then asks once more. Uploads are always Private; making a video public happens in YouTube Studio.

## Layout

```
desktop/
  src/                 React UI (screens/, components/, lib/)
  src/lib/shorts.ts    the Short view model: contracts, stations, next step
  src-tauri/src/       Rust: engine discovery, file reads, the task queue, process trees
  tests/               Vitest for the UI logic (npm test); cargo test for the Rust side
  scripts/             tauri.ts and cargo.ts: run the CLIs with the caches on drive E
```

The UI imports the engine's domain modules (`@engine/domain/...`) directly, so the app and the
scripts check files with the same contracts. Brand colours and faces come from
`src/brand/tokens.ts`.

## Checks

```sh
npm run check    # in desktop/: typecheck, vitest, cargo test, cargo clippy -D warnings
```
