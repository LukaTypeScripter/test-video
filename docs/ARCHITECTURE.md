# Architecture

**Status:** Proposed (Phase 0, revised 2026-12-07 after the creator's decisions: Python engine, no
Blender, tech-satisfying Shorts first). The Shorts pipeline and the shared foundation are designed in
detail. The documentary track is summarized. The studio UI is outlined only, on purpose: the constraint
says to design it from real workflow needs.

---

## 1. Principles

- **Real output first.** Every step ends in an MP4, a still or a passing test, not a mockup.
- **Two runtimes, one contract.** TypeScript orchestrates and composes; Python computes. They exchange
  only JSON files validated on both sides, plus generated data files. There are no embedded
  interpreters, no servers between them and no shared memory. Control flows one way: TypeScript starts
  Python.
- **One owner per responsibility** (§2). Nothing is computed in both languages.
- **Python only where it earns its place:** heavy computation, data precomputed across frames, signal
  processing and media analysis. Light motion (a simple ease or wave) is computed directly in the scene.
- **Deterministic.** The same configuration, seed and engine version give identical output. Python uses
  seeded NumPy generators; Remotion animates only from `useCurrentFrame()` and baked data.
- **Files are the database.** Each Short and each episode is a folder of readable, validated files.
- **Everything heavy stays on drive E:** caches, temp files, Python, renders and tools.
- **$0.** No component requires a paid service.

---

## 2. System overview

```text
 Creator + Claude Code ── choose, configure, review, approve
          │
          ▼
 TypeScript orchestrator  (npm run make-short / render / qa …)
          │  writes job.json (contract)            reads result.json (contract)
          ├──────────────► Python engine  ─────────────► generated/
          │                (uv run …)                     motion.bin  events.json  audio.wav
          ▼
 Remotion + React Three Fiber composition  ◄── reads generated/ files
          │  renderMedia(): FFmpeg inside Remotion encodes the picture and executes the audio mix
          ▼
 Python media QA  (ffprobe / FFmpeg filters / frame inspection)  ──► QA report
          │
          ▼
 Creator review ─► approval ─► publishing package ─► creator uploads manually
```

| Responsibility | Owner |
|---|---|
| Contract definitions (single source) | TypeScript (Zod) → JSON Schema → generated Pydantic models |
| Orchestration, job records, caching, render pipeline | TypeScript `scripts/` |
| Algorithms, simulations, procedural layouts, choreography | Python `generators/`, `sim/`, `procedural/` |
| Sound synthesis and the synthesized-effects stem | Python `audio/` |
| Picture: 3D and 2D visuals, typography, framing, preview | Remotion + React Three Fiber |
| Encoding and executing the audio mix | FFmpeg, inside Remotion's render |
| Media QA: technical, picture, audio, loop seam | Python `media/` |
| Editorial QA (documentaries: claims, script approval) | TypeScript domain |
| Review and approval | The creator only |

**Audio mixing.** Python synthesizes and pre-mixes the effects stem, because it knows every event. The
composition places stems (effects, an optional music bed, narration for documentaries) with volumes and
fades. FFmpeg executes that mix inside Remotion's render. So the mix has a single definition and is not
re-done by a second tool.

---

## 3. Repository layout

```text
E:\engine-editor\
├── INVISIBLE_LAYER_SPEC.md, ZERO_BUDGET_CONSTRAINT.md, PROJECT_STATE.md
├── package.json                 # exact pins; npm scripts are the creator's commands
├── tsconfig.json                # strict
├── remotion.config.ts
├── .npmrc                       # cache=E:\engine-editor\.cache\npm
├── tools.example.json           # paths to ffmpeg, ffprobe and uv (tools.json is local and gitignored)
├── contracts/                   # generated JSON Schemas (committed) + fixtures/ shared by both test suites
│
├── src/                         # everything the Remotion bundler sees
│   ├── index.ts, Root.tsx       # compositions: SatisfyingShort (9:16), sandboxes; later Episode (16:9), Thumbnail
│   ├── brand/                   # tokens (from brand/brand.json), font loading
│   ├── domain/                  # pure TypeScript + Zod: no React, no node:fs
│   │   ├── contracts/           #   job configs and results shared with Python (THE schema source)
│   │   ├── short.ts             #   satisfying Short metadata, status, approvals, performance
│   │   └── qa.ts                #   QA report schema and merge rules
│   ├── generators/              # one renderer per generator, drawing its motion data
│   │   ├── sorting-machine/
│   │   ├── packet-flow/
│   │   └── chip-assembly/
│   └── lib/                     # motion-data loader, cameras, materials, safe-area guide
│
├── scripts/                     # TypeScript command-line tools
│   ├── doctor.ts                #   tools, versions, free space, cache locations
│   ├── make-short.ts            #   create a Short folder, run the generator, render a preview
│   ├── render.ts                #   render pipeline (§7)
│   ├── qa.ts                    #   run Python media QA, merge editorial checks, write the report
│   ├── contracts.ts             #   Zod → JSON Schema → Pydantic; --check mode for drift
│   ├── export-package.ts        #   publishing package
│   └── lib/                     #   child processes, environment (TEMP, UV_*), job records, hashing
│
├── engine/                      # Python engine (uv project)
│   ├── pyproject.toml, uv.lock, .python-version
│   ├── src/invisible_engine/
│   │   ├── cli.py               # python -m invisible_engine <generate|qa|…> --config <file>
│   │   ├── contracts/           # GENERATED Pydantic models: do not edit
│   │   ├── generators/          # sorting_machine.py, packet_flow.py, chip_assembly.py
│   │   ├── sim/                 # deterministic stepping, collisions, easing curves, loop closure
│   │   ├── procedural/          # layouts, packings, tessellations, curves
│   │   ├── audio/               # synthesis voices, event → stem renderer, loop wrap, peak and loudness
│   │   ├── media/               # ffprobe/FFmpeg wrappers, frame inspection, media QA, loop-seam check
│   │   └── io/                  # motion.bin writer, manifests, config hashing
│   └── tests/                   # pytest, fixed seeds
│
├── shorts/                      # one folder per satisfying Short (§6)
├── episodes/                    # documentary track, later (§11)
├── brand/                       # brand.json, logos/, fonts/
├── references/, docs/
└── .cache/                      # npm, uv, uv-managed Python, tmp, Remotion bundle cache (gitignored)
```

---

## 4. Contracts between TypeScript and Python

**Single source.** Contracts are written in Zod under `src/domain/contracts/`.

```text
Zod (TypeScript)  ──z.toJSONSchema()──►  contracts/*.schema.json  ──datamodel-codegen──►  engine/.../contracts/*.py (Pydantic v2)
```

- `npm run contracts` regenerates both outputs. `npm run contracts -- --check` fails if the generated
  files differ from what is committed.
- `contracts/fixtures/*.json` holds example documents. Vitest validates them with Zod and pytest
  validates them with Pydantic, so both sides agree on the same bytes.
- Every document carries `schemaVersion` (major.minor). Python refuses an unknown major version.
- Both sides validate at the process boundary. TypeScript validates the job before writing it and the
  result after reading it. Python validates the job on load and the result before writing it.

Core contracts:

| Contract | Written by | Content |
|---|---|---|
| `GeneratorJob` | TypeScript | `jobId`, `generator` (a discriminated union on `type` with that generator's parameters), `seed`, `fps`, `durationInFrames`, `width`, `height`, `loop`, `outputDir` |
| `GeneratorResult` | Python | `jobId`, `engineVersion`, `configHash`, `durationInFrames`, `fps`, motion manifest (file, dtype, shape, channel names), object list, events file, audio (file, sample rate, channels, peak dBFS, measured loudness), `warnings[]` |
| `SoundEvent` | Python | `frame`, `kind` (click, tick, chime, pluck, thock, whoosh), `value`, `gain`, `pan` |
| `MediaQaJob` / `MediaQaResult` | TypeScript / Python | Render path, expected format and duration, loop expectation → check results |

---

## 5. Generated data formats

- **`motion.bin`**: little-endian float32, shape `[frames][objects][channels]`, for example position,
  rotation quaternion, scale and emissive intensity. It is baked at the output frame rate, so the
  renderer indexes it directly with no interpolation. Budget: 45 s at 30 fps × 500 objects × 9 channels
  × 4 bytes ≈ 24 MB.
- **`events.json`**: sound and visual events sorted by frame.
- **`audio.wav`**: 48 kHz stereo, exactly `durationInFrames / fps` seconds long, loop-wrapped (§7).
- **`result.json`**: the `GeneratorResult` contract.
- The composition loads `motion.bin` once (`fetch` + `delayRender`) into a `Float32Array` and reads the
  slice for the current frame. Many objects are drawn with instanced meshes.

---

## 6. Satisfying Short pipeline

```text
npm run make-short -- --generator sorting-machine --seed 7 --params shorts/params/merge-sort-chips.json
```

Folder per Short:

```text
shorts/S0007-merge-sort-chips/
├── short.json          # title working name, generator, params, seed, status, variation note, approvals, performance
├── generated/          # job.json, result.json, motion.bin, events.json, audio.wav, engine log
├── previews/           # preview renders
├── output/             # final renders (versioned, never overwritten) + jobs/<jobId>.json + logs
├── qa/                 # QA reports (JSON + Markdown)
├── review/notes.md     # timestamped notes
└── publish/            # title options, description, hashtags, pinned comment, cover frame
```

1. Create the folder and `short.json` (status `draft`).
2. Write `generated/job.json`. Its hash plus the engine version is the cache key; an identical earlier
   result is reused instead of regenerated.
3. Run `uv run --project engine python -m invisible_engine generate --config <job.json>`. Logs go to
   a file. A non-zero exit marks the job failed with an error summary.
4. Validate `result.json` with Zod and check that each file exists and its size matches the declared
   shape.
5. Render a preview (§8) of `SatisfyingShort` with the result path as props.
6. Run media QA (§9).
7. The creator reviews. Then: final render → QA → approval → `npm run export-package`.

### Loops

- **Picture:** each generator closes its loop, so the state at frame N equals the state at frame 0. The
  generator asserts this (maximum position difference below a tolerance), and QA checks the decoded first
  and last frames.
- **Sound:** synthesis is circular. Any sound tail that runs past the end wraps around and is mixed into
  the start, so the audio loops without a click or gap.
- Remotion renders frames 0 … N−1.

### Framing and hook

- 1080 × 1920. The main action stays clear of the Shorts interface at the bottom and right. A safe-area
  guide appears in Remotion Studio previews only, and is switched off in renders by the composition
  itself.
- Motion begins at frame 0. There is no intro card. A brand mark, if any, is small and never covers
  the action.

---

## 7. Sound synthesis (Python, `audio/`)

- **Voices:** click (short filtered noise burst), tick (short sine with a fast decay), chime (FM bell),
  pluck (Karplus–Strong string), thock (low sine plus noise), whoosh (band-passed noise sweep).
- **Mapping:** event values map to pitch on a musical scale, pentatonic by default so overlapping notes
  stay consonant. Horizontal position maps to stereo pan, and event kind maps to voice.
- **Organic feel:** small, seeded variations in pitch, timing and level.
- **Mix:** summed to stereo with per-voice gain staging and a limiter. The peak is checked in Python;
  loudness is measured by FFmpeg `ebur128` in QA. The loudness target is a setting the creator chooses.
- **Optional music bed:** a YouTube Audio Library track with its license recorded. Off by default.

---

## 8. Render pipeline (shared by Shorts and documentaries)

```text
npm run render -- --item shorts/S0007-merge-sort-chips --preset preview
```

1. **Load and validate** the item's files. A preflight checks for missing files, contract mismatches and
   unknown-rights assets (a warning for previews, a hard stop for finals).
2. **Create a job record** in `output/jobs/<jobId>.json` (status `queued`) and a log file. The job stores
   a snapshot of its input props, so a retry renders exactly the same thing.
3. **Prepare** (status `preparing`). Set `TEMP`/`TMP` to `.cache/tmp`, make sure Chrome Headless Shell is
   present, and bundle the project, reusing the cache when the source hasn't changed.
4. **Render** (`rendering`, then `finalizing`). `renderMedia()` writes to a temporary file. `onProgress`
   updates the job with real frame counts and the stage.
5. **Validate.** ffprobe checks the codec, dimensions, frame rate, duration (±1 frame) and audio stream.
   Only then does the file move to its final name and the job become `completed`. Otherwise the job is
   `failed` and the file is kept for inspection.
6. **Never overwrite.** Finals are versioned (`final-v003.mp4`). A newer preview may replace an older one.
7. **Retry and cancel.** `--retry <jobId>` re-runs from the snapshot. Ctrl+C cancels through the cancel
   signal and records `cancelled`.

Presets, as starting values to tune against Step 2 measurements:

| Preset | Short (9:16) | Episode (16:9) | Settings |
|---|---|---|---|
| `preview` | 540 × 960 (scale 0.5) | 960 × 540 | Higher CRF, fast x264 preset |
| `standard` | 1080 × 1920 | 1920 × 1080 | 30 fps, H.264, normal CRF |
| `high` | 1080 × 1920 | 1920 × 1080 | Lower CRF, slower x264 preset; 60 fps only if A15 shows it is worth the time |

**Delivering generated files to the renderer:** either the item folder is handed to the bundler as its
public folder, or a small local file server with HTTP range support serves it. This is decided in
Step 2 after measuring the copy cost of the first option.

---

## 9. Quality checks

```text
npm run qa -- --item shorts/S0007-merge-sort-chips --render output/final-v001.mp4
```

| Group | Checks | Runs in |
|---|---|---|
| Technical | H.264, dimensions, aspect ratio, frame rate, duration matches the result, audio stream present, audio and video durations match | Python (ffprobe) |
| Picture | Black frames (`blackdetect`), frozen animation (`freezedetect`), spot stills for human review | Python (FFmpeg, Pillow) |
| Audio | Long silences (`silencedetect`), clipping (peak), loudness (`ebur128`) | Python (FFmpeg) |
| Loop | First and last decoded frames match within a threshold; audio continuity across the seam | Python |
| Variation | `short.json` has a variation note saying how this Short differs from earlier ones in concept, generator or treatment | TypeScript |
| Editorial | Caption and label text has no placeholders, and any factual statement is marked as checked. For documentaries: script approval and claim links. | TypeScript |

TypeScript merges both result sets into `qa/<render>.qa.json` and `.md`. The report lists passed checks,
warnings, failures, file metadata, render settings, timestamp and tool versions. A warning can be
overridden only with a recorded reason. A failure blocks approval.

---

## 10. Review, approval, publishing, performance

- The creator watches the real MP4, looping, with headphones.
- Notes go in `review/notes.md` with timecodes.
- Approval is recorded in `short.json` under `approvals[]`. **Only the creator approves.** Claude Code
  never sets an approval on its own.
- `publish/` contains three title options, a description, hashtags and a pinned-comment suggestion.
  Facts in captions are checked; titles stay curious without misleading. **The creator uploads manually.**
- **Performance:** the creator may copy real numbers from YouTube Studio into `short.json` under
  `performance[]` (date, views, average view duration, percentage viewed, likes, subscribers gained).
  These drive Step 5 decisions. Nothing is estimated. An Analytics API connection is optional and
  later.

---

## 11. Documentary track (Steps 6–8, summary)

It keeps the design from the first audit draft, adapted to the shared foundation:

- **Episode folder:** `episodes/<NNN-slug>/` with `episode.json`, `research/claims.json`,
  `script/script.md`, `storyboard/*.timeline.json`, `assets/manifest.json`, `audio/` (narration, music,
  sfx), `previews/`, `output/`, `qa/`, `review/` and `publish/`.
- **The timeline is the timing authority.** It is measured in frames, with scene clips, audio clips and
  section markers. Clips have `timingSource: auto | manual`, and manual timing is never silently changed.
  The composition length comes from `calculateMetadata()`.
- **Narration** is recorded in Audacity, with block boundaries marked on a label track. An
  `import-labels` script maps the labels to script block IDs.
- **Scenes** follow a Zod discriminated-union contract and are aspect-aware: Shorts re-frame rather than
  crop. They run in Three.js / Remotion, with Python precomputing data where it helps.
- **Editorial QA** covers claims, sources and approvals. Thumbnails come from `renderStill()`.

---

## 12. Dependencies (installed in Step 2, exact pins)

### Node (npm registry, 2026-12-07)

| Package | Version | Purpose |
|---|---|---|
| `remotion`, `@remotion/cli`, `@remotion/bundler`, `@remotion/renderer`, `@remotion/three`, `@remotion/fonts`, `@remotion/media-utils` | 4.0.549 | Composition, preview, rendering, frame-synced 3D, fonts, audio info |
| `react`, `react-dom` | 19.3.1 | |
| `three` | 0.187.0 | |
| `@react-three/fiber` | 9.8.2 | |
| `@react-three/drei` | 10.7.9 | |
| `zod` | 4.6.7 | Contracts and validation |
| `@fontsource/space-grotesk`, `@fontsource/inter`, `@fontsource/ibm-plex-mono` | current | Local OFL font files |
| dev: `typescript` | 7.0.2 (fallback per A4) | |
| dev: `vitest` | 5.1.2 | |
| dev: `@types/react`, `@types/three`, `@types/node` | current | |

### Python (PyPI, 2026-12-07)

| Package | Version | Purpose |
|---|---|---|
| CPython | Newest version for which every pinned package ships Windows wheels; pinned in `.python-version` at setup | Runtime (managed by uv) |
| `numpy` | 2.5.5 | Arrays, simulation, synthesis |
| `scipy` | 1.18.1 | Filters and signal processing for synthesis; spatial helpers |
| `pydantic` | 2.14.4 | Generated contract models, validation |
| `pillow` | 13.0.0 | Frame inspection |
| dev: `pytest` | 9.2.0 | Tests |
| dev: `mypy` | 2.4.1 | Strict type checks (with the Pydantic plugin) |
| dev: `ruff` | 0.17.6 | Lint and format |
| dev: `datamodel-code-generator` | 0.108.0 | JSON Schema → Pydantic |

Tools: uv 0.13.13 (standalone binary in `E:\Apps\uv`) and a portable FFmpeg build (`E:\Apps\ffmpeg`).
Added only when a need appears: `opencv-python-headless` (heavier frame analysis), `trimesh` (glTF
geometry export).

---

## 13. Environment and disk

The orchestrator starts every child process with:

```text
TEMP / TMP              = E:\engine-editor\.cache\tmp
UV_CACHE_DIR            = E:\engine-editor\.cache\uv
UV_PYTHON_INSTALL_DIR   = E:\engine-editor\.cache\uv-python
```

Tool paths come from `tools.json`. `npm run doctor` prints tool versions, free space on C and E, and
whether any cache exists on C.

---

## 14. Testing and evidence

- **pytest:** generator determinism (same seed gives the same hash), loop closure, event ordering,
  synthesis length, peak and wrap-around, `motion.bin` layout, contract fixtures, QA checks against
  deliberately broken fixtures.
- **mypy --strict** and **ruff** on `engine/`.
- **Vitest:** contract fixtures, motion loader, QA merge rules, job records.
- **`tsc --noEmit`** with strict settings.
- **`npm run smoke`:** end to end. A tiny generator job → a 3-second 9:16 render → QA → everything must
  pass.
- **Visual and audio evidence:** previews, stills and QA reports for each step are listed in
  `PROJECT_STATE.md`.

---

## 15. Secrets

The zero-budget path needs none. `.env*` is gitignored, and no secret is ever written to item files.

---

## 16. Studio app (Step 9, started 2026-12-14)

The creator chose a desktop app over a local web app: `desktop/`, Tauri 2 with a React + Vite
window (see `desktop/README.md`). It covers the Shorts workflow only; the left navigation leaves room
for documentaries.

- **The engine stays the engine.** The app runs the same scripts the CLI runs (`scripts/*.ts`, one
  child process each) and reads the files they write. It keeps no state of its own, so the CLI and
  Claude can work on the same Shorts at the same time; the window re-reads files after each task
  and when it regains focus.
- **One set of contracts.** The window imports the pure domain modules (`src/domain`,
  `src/brand`) through the `@engine` alias and checks every file with the same Zod schemas.
  Moved there for this: the render job schema (`src/domain/render-job.ts`), `defaultSound`,
  `VARIATION_NOTE_MIN` and the Shorts safe-area zones (`src/brand/safe-area.ts`).
- **Rust is the only door to the machine** (`desktop/src-tauri`): it finds the engine, validates
  every folder and path it is given, plans each task as a whitelisted script with `--name=value`
  options, and reads and writes files only inside `shorts/`. The window has no file system or
  shell permissions; media reaches it through Tauri's asset protocol, scoped to `shorts/` and
  `public/flags/`.
- **Tasks.** Renders, QA, stills, generator runs, approvals and uploads run one at a time in a
  queue; the doctor and the upload check start at once. Each task runs in a Windows job object, so
  stopping it stops everything it started. Cancel writes `cancel` to the script's stdin
  (`scripts/lib/parent-cancel.ts`); a script that does not stop within 20 s is ended.
- **Gates.** Approval and upload go through `approve.ts` and `youtube.ts` exactly as on the
  command line, with the creator's own words and a second confirmation; uploads stay Private.

`@remotion/player` is not used: the review player plays the rendered MP4, which is what QA checked
and what would be uploaded.
