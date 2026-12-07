# Project State

**Last updated:** 2026-12-07
**Current step:** 2 — Foundation, in progress on branch `step-2-foundation`.
**Next action:** finish the smoke render and its QA, run the benchmarks (2.18), then the Step 2 gate review.

## Where things are

- Project root: `E:\engine-editor`, moved from the Desktop at the creator's request. The Desktop folder
  `%USERPROFILE%\Desktop\engine-editor` was left empty and untouched.
- Source of truth: `INVISIBLE_LAYER_SPEC.md` (amended copy). Budget rules: `ZERO_BUDGET_CONSTRAINT.md`.
- Audit: `docs/PROJECT_AUDIT.md` · Architecture: `docs/ARCHITECTURE.md` · Plan and checklist:
  `docs/IMPLEMENTATION_PLAN.md`

## Decisions made

| Date | Decision | By |
|---|---|---|
| 2026-12-07 | Project lives on drive E (`E:\engine-editor`) | Creator |
| 2026-12-07 | $0 additional budget; no paid APIs or services | Creator |
| 2026-12-07 | Remotion under the individual Free License | Creator |
| 2026-12-07 | Python is a core engine runtime: uv, pytest, typed JSON contracts | Creator |
| 2026-12-07 | No Blender; all 3D in Three.js inside Remotion | Creator |
| 2026-12-07 | First product: tech-satisfying 9:16 Shorts, 15–45 s, seamless loops | Creator |
| 2026-12-07 | Sound synthesized in Python from animation events | Creator |
| 2026-12-07 | Documentaries follow the Shorts track | Creator |
| 2026-12-07 | "Let's implement": Step 2 started. Git stays local (no remote chosen); free tools go to `E:\Apps` | Creator (defaults applied where no answer was given) |
| 2026-12-07 | Generated media reaches the renderer through a local read-only file server (range requests, CORS), not by copying into `public/` | Engineering; see Step 2.17 |
| 2026-12-07 | Python packages are installed by `npm run setup:engine` (curl + hash check + offline uv install), and `uv run` uses `--no-sync`, because uv's own downloader stalls on this machine | Engineering; see "Machine notes" |

## Open decisions

1. Git: local only for now. Add a private remote later if wanted.
2. Step 3 generator concepts (Sorting Machine, Packet Flow, Chip Assembly): confirm or swap at the Step 2 gate.

## Installed so far

| Tool | Version | Where | How it was checked |
|---|---|---|---|
| uv | 0.13.13 | `E:\Apps\uv` | SHA-256 of the release zip matched the published checksum |
| FFmpeg (gyan.dev essentials) | 9.1 | `E:\Apps\ffmpeg` | SHA-256 matched; QA filters present |
| npm packages | exact pins in `package.json` (293 packages) | `node_modules` on E | `npm install`: 0 vulnerabilities; lockfile integrity hashes |
| Chrome Headless Shell (Remotion) | 158.0.8127.2 | `node_modules\.remotion` | Downloaded again with TLS certificate checking on (see Machine notes) |
| CPython (uv-managed) | 3.15.2 | `.cache\uv-python` | Starts; `platform` queries answer |
| Engine Python packages | exact pins in `engine/uv.lock` (34 packages + the engine, editable) | `engine\.venv` | Each wheel's SHA-256 matched `uv.lock`; offline install: uv reported "Prepared 34 packages in 16m 21s", installed in 3.5 s; `npm run doctor`: 35 locked packages, 0 mismatched |

Paid tools: none. Cost so far: $0.

## Machine notes (2026-12-07)

- **Process start-up is intermittently very slow** (a plain `python -c` took 11 s; `ls`, `grep` and ripgrep
  sometimes time out). Windows process listing (`tasklist`, `Get-CimInstance`, `ps -W`) hangs or takes
  over a minute, and WMI queries were backed up for several minutes. Likely security scanning or system
  load; not caused by this project's code. Long jobs therefore run in the background with watchers.
- **uv's own downloads stall** (small metadata requests work; wheel downloads stop mid-stream for minutes),
  while `curl` fetches the same files at about 2.2 MB/s. Workaround: `npm run setup:engine` downloads the
  exact locked wheels with curl, checks each SHA-256 against `uv.lock`, and installs offline. Same versions,
  same hashes; only the downloader differs.
- **`NODE_TLS_REJECT_UNAUTHORIZED=0` is set in this Windows environment.** It turns off certificate checks
  for Node programs. It was not changed. The first Chrome Headless Shell download ran with it, so that copy
  was deleted and downloaded again with the variable unset for that command; the verified download
  succeeded, so this network path has no TLS interception. npm installs are protected by lockfile integrity
  hashes. The creator may want to remove the variable unless something needs it.
- **Drive C is below the 20 GB floor: 18.7 GB free** (`npm run doctor`, 2026-12-07; about 20 GB a week
  earlier). This project writes nothing large to C: `scripts/lib/env.ts` points TEMP/TMP, the uv cache and
  Python at `.cache` on E, Remotion's bundle goes to `.cache/remotion-bundle`, and pytest's temp folder is
  pinned to `.cache/pytest`. The first pytest run, before that pin, left 2.7 MB under the user temp folder
  on C. The rest of the drop is outside this project; freeing space on C is the creator's call.
- **Python start-up is very slow here: 69–77 s to load the engine CLI** with the venv's Python, 78–86 s
  through `uv run` (three runs each, 2026-12-07). `python -X importtime` put 43 s in imports, 28 s of it
  in `scipy.signal` (used only for two filter functions in the sound voices); the rest is interpreter
  start-up. On a normal machine this takes about a second, so file scanning on load is the likely cause
  (not confirmed). Changes: the CLI imports each command's modules only when that command runs (QA no
  longer loads `scipy.signal`), the orchestrator starts the venv's Python directly instead of `uv run`,
  and engine logs now carry stage lines with elapsed time plus each run's wall time.
- During the second smoke run, full QA took 15 min (19 s in the first run) while Windows process queries
  (`tasklist`, `Get-Process`) also hung; C: free space dipped from 18.7 to 15.6 GB and recovered to
  17.7 GB within minutes. No large new files were found on C; the cause was not identified.
- Earlier stopped `uv sync` runs left orphaned `uv.exe` processes holding locks. They exited on their own;
  `Get-Process` filtered to this project's paths later found none.

## Known issues (found by QA, not yet fixed)

1. **Loudness is about 6 LU under target.** The smoke Short measured −20.2 LUFS integrated against the
   −14 LUFS target, with true peak at −1.0 dBFS. The mixer normalizes peak only, and short percussive
   ticks have a high peak-to-average ratio. YouTube turns loud uploads down but does not turn quiet ones
   up, so this Short would play quieter than its neighbours. Fix in Step 3 sound design: measure
   loudness in the engine (ITU-R BS.1770) and add a sustained layer and/or a true-peak limiter, so
   loudness reaches target without clipping. QA already reports it as a warning.
2. Browser console shows one `THREE.Clock ... deprecated` notice per render tab. It comes from three.js
   via React Three Fiber's internals, is harmless, and cannot be hidden without hiding all warnings.

## Running processes

Recorded at each status report in the conversation; nothing is left running between tasks.

## Measurements

Machine: Intel Core Ultra 7 270K Plus, 24 threads, 127 GB RAM. Render concurrency 12 (half the threads).

**The machine's speed varied about 30× during these measurements**, so they are not yet a basis for
production planning. Starting a trivial program (`ffprobe -version`) took 3.9–15.2 s in the slow period
(normally well under 1 s), and `tasklist`, `Get-Process`, `typeperf` and Git Bash `ps` all hung.

| Run (2026-12-07) | Clip | ms per frame (render + encode) | Other timings |
|---|---|---|---|
| Smoke 1, normal period | 1080×1920, 96 objects, 90 frames | **132** | bundle 20.8 s (cold), select 5.3 s, probe QA 27.9 s |
| Smoke 2 | same | **186** | bundle 6.4 s (warm), full QA 15 min (stalled) |
| Smoke 3, slow period | same | 4,470 | bundle 45 s, select 55 s, full QA 54 s |
| Bench 100-540p, slow period | 540×960, 100 objects, 60 frames | 4,485 | process start 15.2 s |
| Bench 100-1080p, slow period | 1080×1920, 100 objects, 60 frames | 4,607 | process start 3.9 s |

In the slow period, 540p and 1080p cost the same per frame, so frames were waiting on something rather
than being limited by rendering work. The benchmark was stopped after two of seven cases; the
1,000 / 10,000-object and 60 fps cases are still to be measured in a normal period.
Results file: `bench/results-2026-12-07T17-57-55-354Z.json`.

Disk: the 3 s smoke Short is 1.0 MB as a final MP4; its generated files (motion, events, audio) are
about 0.75 MB. A 2 s benchmark clip generated about 0.5 MB.

Rough reading from the normal-period runs only: at about 130–190 ms per frame, a 30 s Short at 30 fps
(900 frames) renders in about 2–3 minutes. To be confirmed by the benchmark.

## Evidence log

| Step | Evidence | Location |
|---|---|---|
| 1 | Audit documents | `docs/` |
| 2.4 | `npm install` log: 293 packages, 0 vulnerabilities | conversation |
| 2.5 | Wheel download log with hash checks (35 wheels incl. uv_build) | `.cache/fetch-wheels.log` |
| 2.5 | Offline engine install: 34 packages + editable engine | `.cache/setup-engine-run.log` |
| 2.6–2.11 | Python: ruff check and format clean, mypy strict clean (29 files), pytest 35 passed. Found and fixed a real bug: the mixer added stereo signals along the wrong axis | `.cache/py-check.log` |
| 2.6–2.11 | TypeScript: `tsc --noEmit` clean, Vitest 16 passed, `contracts:check` in sync, `doctor` all ok except free space on C | `.cache/ts-check.log` |
| 2.x | Commits on `step-2-foundation`: 49452ae build setup, f1df9f7 contracts, abbae5c generator and audio, a8caadf media QA and CLI, c024a5a contracts line-ending fix | `git log` |
