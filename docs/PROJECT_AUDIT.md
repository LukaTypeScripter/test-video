# Project Audit — Phase 0 / Step 1

**Date:** 2026-12-07 (revised the same day after the creator's decisions)
**Scope:** Repository, runtime environment, hardware, dependencies, rendering capability, licenses, risks.
**Inputs read:** `INVISIBLE_LAYER_SPEC.md` (full, now amended), `ZERO_BUDGET_CONSTRAINT.md` (full), three
reference images, and the creator's decisions listed in §2.
**Changes made during the audit:** created `E:\engine-editor`, copied the spec and reference images into it,
amended the project's copy of the spec (amendments 2–4, §26), and wrote `docs/` and `PROJECT_STATE.md`.
Nothing was installed or configured, and no application code was written.

---

## 1. Summary

1. **There is no existing code.** The original folder (`C:\Users\lshinjikashvili\Desktop\engine-editor`)
   was empty and was not a git repository. At the creator's request the project now lives at
   **`E:\engine-editor`**. The Desktop folder was left in place, still empty.
2. **The first product is tech-satisfying Shorts.** They are 9:16, 15–45 s, seamless loops, with sound
   synthesized in Python from the animation's events, under the INVISIBLE LAYER brand. Documentaries come
   after (spec §26).
3. **Python is a core engine runtime** next to TypeScript. It uses uv, pytest and typed JSON contracts.
   **Blender is not used**; all 3D is Three.js inside Remotion.
4. **The machine is strong on CPU and memory and weak on graphics.** It has 24 cores and 127 GB of RAM,
   which suits Python simulation, sound synthesis and parallel 2D rendering. It has only integrated Intel
   graphics, so how fast Three.js scenes render is the biggest unknown. It is measured first, in Step 2.
5. **Drive C is full.** It has 20.1 GB free, at the 20 GB floor. npm, uv and the Windows temp folder all
   default to C, so they must be redirected to E before the first install.
6. **Everything required is free.** Remotion is free for an individual creator, and every other component
   is open source. Sound is synthesized, so the Shorts need no licensed audio.
7. **Installs needed (free, all on E):** uv (which also installs a managed Python) and a portable FFmpeg
   build in Step 2. Audacity is needed later for documentary narration. Kdenlive is optional.

---

## 2. Source-of-truth precedence

| Topic | Governing source |
|---|---|
| Budget and paid services | `ZERO_BUDGET_CONSTRAINT.md` |
| Content direction, Python engine, no Blender, Shorts-first order | Creator decisions of 2026-12-07, recorded as spec amendments 2–4 and §26 |
| Build order for the documentary track | `ZERO_BUDGET_CONSTRAINT.md` (after the Shorts track) |
| Product behavior, editorial rules, visual direction, QA, acceptance criteria | `INVISIBLE_LAYER_SPEC.md` |

### Conflicts and resolutions

| Conflict | Resolution |
|---|---|
| Spec Phase 1 builds the app shell and dashboard first (§20); the constraint builds the studio last | The studio UI is the final step (Step 9). Brand tokens apply to video output now. |
| Spec has optional paid provider adapters for voice, image and video (§17, §10.1) | None are built. Documentary narration is recorded manually; Shorts sound is synthesized. |
| Spec: a creator should not edit JSON by hand (§24) | Accepted temporary gap. Claude Code edits files on the creator's instructions, and every operation is a single command. Closed in Step 9. |
| Spec: research assistance through a provider adapter (§5.3) | Research is drafted inside Claude Code sessions, which the subscription covers, and is always stored as *Unreviewed*. |
| The constraint lists Blender as an approved tool | Creator decision: Blender is not used. |
| The constraint's build order is documentary-first | Creator decision: satisfying Shorts first; the documentary track then follows the constraint's order. |

---

## 3. Repository state

| Item | Finding |
|---|---|
| Original folder | `C:\Users\lshinjikashvili\Desktop\engine-editor`: empty, not a git repo |
| New root | `E:\engine-editor` |
| Git | Not initialized yet (planned for the start of Step 2). Global `user.name` is set; `init.defaultBranch` and `core.longpaths` are unset. |
| Remote | None |
| Existing dependencies, config, tests | None |

```text
E:\engine-editor\
├── INVISIBLE_LAYER_SPEC.md        (amended copy; the original in Downloads is unchanged)
├── ZERO_BUDGET_CONSTRAINT.md
├── PROJECT_STATE.md
├── docs/PROJECT_AUDIT.md, ARCHITECTURE.md, IMPLEMENTATION_PLAN.md
└── references/layer.png, voice.png, invisible-layer-logo-concept.png
```

The two images the spec names (`video-studio-overview-reference.png` and
`channel-and-production-system-reference.png`) were **not supplied**. The images supplied instead are
reviewed in §8.

---

## 4. Hardware

| Component | Finding | Implication |
|---|---|---|
| CPU | Intel Core Ultra 7 270K Plus, 24 cores / 24 threads | Plenty for Python simulation and sound synthesis, and for Remotion's parallel frame rendering. |
| RAM | 127.3 GB | Not a constraint. |
| GPU | Intel(R) Graphics (integrated), driver 32.0.101.9033 (2026-09-24). WMI reports 4 GB adapter memory. No discrete GPU. | Three.js renders through headless Chrome's WebGL on this GPU. Speed and correctness are unverified (A2). |
| Display | 1920 × 1080 (ViewSonic VX2776) | A 9:16 preview at full height is 608 px wide on screen. That is fine for review. |
| Audio input | "Microphone (3- High Definition Audio Device)" | Enough for documentary narration later. Quality is untested (A6). Not needed for Shorts. |
| Audio output | Headphones, display audio, S/PDIF | Enough to review sound design. Headphones are recommended for the sync and click checks. |
| OS | Windows 11 Pro 10.0.26300, 64-bit | Long paths are disabled (`LongPathsEnabled = 0`); the short root `E:\engine-editor` mitigates this. |

---

## 5. Software environment

| Tool | Status | Version | Notes |
|---|---|---|---|
| Node.js | Installed | 24.15.0 | Runs TypeScript scripts natively (type stripping); `tsx` may not be needed (A5). |
| npm | Installed | 11.12.1 | Cache is on C (`%LOCALAPPDATA%\npm-cache`) and must be redirected. |
| pnpm / Yarn / Bun | Installed | 10.34.9 / – / – | Not needed. npm is the chosen package manager. |
| Git | Installed | 2.51.0 | |
| GitHub CLI | Installed | – | A remote is optional (see decisions). |
| Google Chrome | Installed | 158.0.8127.108 | Remotion downloads its own Chrome Headless Shell into `node_modules` on E. |
| **Python** | **Not installed** (Store alias only) | – | **Required.** uv installs a managed CPython into `E:\engine-editor\.cache`; no system install. |
| **uv** | **Not installed** | 0.13.13 on PyPI | **Required.** Install the standalone binary to `E:\Apps\uv`. |
| **FFmpeg / ffprobe** | **Not on PATH** | – | **Required** for Python media tools and QA. Install a portable build to `E:\Apps\ffmpeg`. Remotion's own bundled ffmpeg is used only inside Remotion. |
| OBS Studio | Installed | 32.0.2 | Screen recordings (documentary track). |
| Audacity | Not installed | – | Needed later for documentary narration. Not needed for Shorts. |
| Kdenlive | Not installed | – | Optional. |
| Blender | Not installed | – | **Not used** (creator decision). |
| Windows speech voices | Microsoft David, Microsoft Zira (en-US) | – | Not planned. TEMP scratch only if ever used. |
| Playwright browsers | `E:\pw-browsers` | – | Not used until Step 9 UI tests. |
| Docker | Installed on E | – | Not needed. |
| winget | Installed | – | Installs to C by default, so tools use portable builds on E instead. |

---

## 6. Disk, caches and temporary files

| Drive | Free | Use |
|---|---|---|
| C | **20.1 GB** (at the 20 GB floor) | Nothing new. |
| E | 703.9 GB | Project, `node_modules`, Python, caches, renders, tools. |

These default to C and must be redirected:

| Item | Default location | Redirect |
|---|---|---|
| npm cache | `%LOCALAPPDATA%\npm-cache` | Project `.npmrc` → `cache=E:\engine-editor\.cache\npm` |
| uv cache | `%LOCALAPPDATA%\uv\cache` | `UV_CACHE_DIR=E:\engine-editor\.cache\uv` |
| uv-managed Python | `%APPDATA%\uv\python` | `UV_PYTHON_INSTALL_DIR=E:\engine-editor\.cache\uv-python` |
| uv binary | `%USERPROFILE%\.local\bin` | Standalone binary placed in `E:\Apps\uv` |
| Temp files (Remotion bundles and downloads; Python temp files) | `C:\Users\LSHINJ~1\AppData\Local\Temp` | The orchestrator sets `TEMP`/`TMP` to `E:\engine-editor\.cache\tmp` for every child process |
| Tool installs (FFmpeg, later Audacity) | `C:\Program Files` | Portable builds in `E:\Apps\<tool>` |

The orchestrator sets these variables itself, so no global environment change is needed. A
`npm run doctor` command checks free space on C and E and confirms no cache landed on C.

---

## 7. Rendering capability

### Provided by the stack (Remotion 4.0.549, free for an individual)

- `renderMedia()` writes real H.264 MP4 files with configurable resolution, frame rate, CRF, x264 preset
  and scale. `renderStill()` produces thumbnails.
- Progress is truthful. `onProgress` reports rendered and encoded frame counts and the stitching stage.
- Cancelling works through `makeCancelSignal()`.
- `@remotion/three` provides `<ThreeCanvas>`, which keeps React Three Fiber in step with the video frame.
- Remotion executes the audio mix with its bundled FFmpeg during rendering. The mix is defined by the
  composition: a stem per role and per-clip volume.
- Remotion Studio (`npx remotion studio`) is a free local preview tool with Zod-schema prop editing.
- `calculateMetadata()` sets a composition's length from data (the generator result or the timeline).

### Provided by the Python side (free)

- NumPy and SciPy for simulation, procedural layouts, signal processing and sound synthesis.
- A full FFmpeg build for media QA: `blackdetect`, `freezedetect`, `silencedetect`, `volumedetect`,
  `ebur128` and frame extraction for loop-seam checks.

### Not yet known

- Whether WebGL renders correctly and at a usable speed on the Intel GPU (A2), and how the object count
  affects it.
- Real throughput per Short (A7).

---

## 8. Reference images

### `references/layer.png` (dark "NOVA CANVAS / REEL" production dashboard), for the Step 9 studio UI

Use: the storyboard grid of numbered shot cards with timecode and status; the filmstrip above a
multi-track timeline with playhead and timecode ruler; the render queue rail with stage and progress;
dense dark-navy panels with restrained cyan and blue accents; the "style tokens" swatch grid, which maps
to the Brand Kit and generator palettes.

Do not carry over: the name "NOVA CANVAS" (not this channel's, and already used by another company's
product); the render node grid (distributed rendering is out of scope); CPU, GPU and memory gauges and
ETAs unless they show real values; top-bar-only navigation (the spec requires a left navigation); glow
on every element.

### `references/voice.png` ("YouTube content creation workflow" infographic)

Use: the left-to-right stage model as a mental model for the workflow view.

Do not carry over: the **channel performance and revenue figures** (fabricated metrics are forbidden);
the **AI voice and AI image stages** (replaced by Python-synthesized sound, recorded narration and
original visuals from Remotion, Three.js and Python); **automatic upload** (publishing stays a manual,
human step).

### `references/invisible-layer-logo-concept.png` (channel logo)

"IL" monogram with an orbit ring and an Earth-at-night horizon, in the Electric blue / Ice blue palette.
**Rights status: unknown.** Its origin is not recorded, so the creator should confirm who made it before
it appears in a published video. Recommendation: recreate it as an original vector (SVG) for any in-video
brand mark.

---

## 9. Licenses and zero-budget check

| Item | License or terms | Monetized YouTube use | Status |
|---|---|---|---|
| Remotion 4.x | Remotion License; Free License covers individuals and organizations of up to 3 people | Allowed under the Free License | **Creator confirmed: individual Free License.** The license changes at Remotion 5.0, so re-check before upgrading. |
| React, Three.js, React Three Fiber, Drei, Zod, TypeScript, Vitest | MIT / Apache-2.0 | Yes | Confirm from package metadata at install. |
| CPython, uv, NumPy, SciPy, Pydantic, Pillow, pytest, mypy, Ruff, datamodel-code-generator | PSF / MIT / Apache-2.0 / BSD-3-Clause / MIT-CMU (Pillow) | Yes | Confirm from package metadata at install. |
| FFmpeg (portable build) | LGPL or GPL, depending on build | Yes (encoding and analyzing your own media) | OK |
| Python-synthesized sound | Original work generated by this project | Yes | No third-party rights involved. |
| Audacity, Kdenlive, OBS Studio | GPL | Yes. The software license does not cover your output. | OK |
| Space Grotesk, Inter, IBM Plex Mono | SIL Open Font License 1.1 | Yes | Confirm at download. |
| YouTube Audio Library (optional music bed) | YouTube Audio Library license or Creative Commons, per track | Monetization allowed for YouTube Partner Program members; library tracks are not claimed by Content ID | **Record each track's license type.** CC tracks need credit in the description. Treat standard-license tracks as YouTube-only. |
| NASA imagery (documentary track) | Generally not copyrighted in the US; third-party items are marked | Usually allowed; some commercial uses need NASA coordination; no logos or implied endorsement | **Verify each image** before use. |

Nothing in the core workflow requires money.

---

## 10. Assumptions to validate

| ID | Assumption | How and when | Fallback |
|---|---|---|---|
| A1 | Remotion 4.0.549 renders on Node 24.15 on this machine (its renderer declares no `engines` field) | Step 2 smoke render | Portable LTS Node on E |
| A2 | Three.js renders correctly in Chrome Headless Shell with `gl: "angle"` on the Intel GPU at usable speed with 100 / 1,000 / 10,000 instanced objects | Step 2: measure ms/frame at 540×960 and 1080×1920 | `swangle` (software, slower); fewer objects; simpler materials |
| A4 | TypeScript 7.0.2 (current on npm) works with the toolchain | Step 2: `tsc --noEmit`, Vitest, Remotion bundle | Pin the newest TypeScript version that does work |
| A5 | Node's built-in TypeScript support runs `scripts/*.ts` | Step 2 | Add `tsx` |
| A6 | The connected microphone gives usable narration quality | Step 6 (documentaries) | Room setup and noise reduction; a better microphone is optional and costs money |
| A7 | Render time per Short (and later per 10-minute episode) is acceptable | Step 2 measurement, extrapolated per item | Preview preset for iteration; fewer objects |
| A9 | Disk use per Short and per episode stays modest | Measured in Step 4 | Clean old previews |
| A10 | The Remotion bundler and the Node scripts can share the same TypeScript domain modules | Step 2 | Keep domain code free of bundler- or Node-specific features |
| A11 | uv installs and runs a managed CPython entirely on E, with nothing written to C | Step 2, checked by `npm run doctor` | Adjust uv settings; portable Python |
| A12 | Zod 4's JSON Schema output converts cleanly to Pydantic models with datamodel-code-generator | Step 2, contract round-trip tests on shared fixtures | Hand-written JSON Schema as the source |
| A13 | Python-synthesized sound is good enough for the satisfying genre | Step 3, creator listening review | More synthesis voices; optional recorded foley through Audacity |
| A14 | A loop-seam check (first vs last frame difference, audio continuity) reliably catches broken loops | Step 2, tested against deliberately broken fixtures | Manual loop review only |
| A15 | 30 fps looks smooth enough for the genre; 60 fps costs about double the render time | Step 2: render both and compare | Keep 30 fps |

(A3 from the first draft, about Remotion's bundled ffmpeg filters, no longer applies: a portable FFmpeg
is installed for the Python media tools anyway. A8, about whisper.cpp, moved to the documentary track
and is optional.)

---

## 11. Risks

| # | Risk | Impact | Likelihood | Mitigation |
|---|---|---|---|---|
| R1 | Drive C fills up from caches, temp files or Python installs | High | High if not redirected | All caches, temp files, Python and tools on E; the orchestrator sets the variables; `doctor` checks C before and after installs |
| R2 | 3D renders slowly or incorrectly on the integrated GPU | High | Medium | Measure in Step 2 before building generators; instanced meshes; object budgets per generator; half-scale preview preset |
| R3 | Remotion terms change at 5.0 | Medium | Known future event | Pin 4.0.549 exactly; read the new license before upgrading |
| R4 | Very new major versions (TypeScript 7, Vite 8, React 19.3, Zod 4, NumPy 2.5) break tooling | Medium | Medium | Exact pins and `uv.lock`; upgrade one package at a time |
| R5 | No video is guaranteed to go viral | High (expectations) | Certain | Design for the genre's levers, measure real performance, iterate. Never fabricate metrics. |
| R6 | Shorts become repetitive, which hurts audiences and monetization (YouTube excludes mass-produced or repetitive content) | High | Medium | A new seed is not a new video; each Short needs a different concept, generator or treatment; QA asks for a variation note |
| R7 | Two runtimes add complexity | Medium | Medium | Single direction of control (TypeScript calls Python); JSON-only contracts; one owner per responsibility; Python only where computation is heavy or precomputed |
| R8 | The contracts drift between TypeScript and Python | Medium | Medium | One source (Zod) → JSON Schema → generated Pydantic; `contracts:check` fails on drift; shared fixtures tested on both sides |
| R9 | Animation that is not frame-deterministic flickers between parallel render tabs | High | Medium | Animate only from `useCurrentFrame()` and baked Python data; seeded random everywhere |
| R10 | Media used without verified rights | High | Low (sound is synthesized) | Asset manifest with license fields; QA fails a final that uses an unknown-rights asset |
| R11 | Fonts not loaded at render time silently fall back | Medium | Medium | Load local font files and wait for them; visual check in QA |
| R12 | Long Windows paths break an install | Low | Low | Short root; enable `LongPathsEnabled` only if needed (admin) |
| R13 | Data loss | High | Low | Git from Step 2; atomic writes; generated files are reproducible from config and seed |

---

## 12. Spec coverage

| Spec area | Step |
|---|---|
| Render foundation: real MP4, H.264, 9:16 and 16:9, presets, truthful progress, validation, retry (§11) | **Step 2** |
| Python engine, uv, pytest, typed contracts (amendment 2) | **Step 2** |
| Sound synthesized from events; loop seam; media QA (§26, §13) | **Step 2** (foundation), **Step 3** (quality) |
| Tech-satisfying generators (§26.3) | **Step 3** |
| Satisfying Shorts: review, approval, publishing package, manual upload (§26.4, §15.2) | **Step 4** |
| Iteration from real performance data (§26.5, §23) | **Step 5** |
| Documentary scenes, 60-second prototype, recorded narration (§8, §10, §20 Phase 2) | **Step 6** |
| Research, claims, script, storyboard and timeline, editorial QA, thumbnails, Episode 001 and its Shorts (§5–§7, §13–§15) | **Step 7** |
| Episode 002 with a distinct look (§19) | **Step 8** |
| Dashboard, episodes, editors, libraries, queue UI, settings (§4, §9.4) | **Step 9** |
| Paid provider adapters (§17) | **Not planned** (zero budget) |
| YouTube upload and analytics API | **Later, optional**, with explicit approval and OAuth |
| Multi-user, cloud, distributed rendering, billing (§3.2) | **Out of scope** |

---

## 13. Decisions

Already decided by the creator (2026-12-07): project on drive E; $0 budget; Remotion individual Free
License; Python engine with uv, pytest and typed contracts; no Blender; tech-satisfying 9:16 Shorts of
15–45 s first; sound synthesized in Python; documentaries afterwards.

Still needed before Step 2:

1. **Approve this audit and `docs/IMPLEMENTATION_PLAN.md`.**
2. **Approve the free installs on E:** uv in `E:\Apps\uv` (plus a managed Python in `.cache`), a portable
   FFmpeg in `E:\Apps\ffmpeg`, and the npm and Python packages pinned in `docs/ARCHITECTURE.md`.
3. **Git:** a local repository on `main` with one branch per step. Should a private GitHub remote be
   created (free), or should the repository stay local only?

Needed at the Step 3 gate: confirm the three generator concepts proposed in the plan, or swap any of them.

---

## Sources consulted

- Remotion license: <https://cdn.jsdelivr.net/npm/remotion@4.0.545/LICENSE.md>, FAQ
  <https://www.remotion.dev/docs/license/faq>, pricing <https://www.remotion.dev/docs/license/pricing>
- YouTube Audio Library: <https://support.google.com/youtube/answer/3376882>
- NASA images and media guidelines: <https://www.nasa.gov/nasa-brand-center/images-and-media/>
- Package versions: the npm registry (`npm view`) and PyPI JSON API, 2026-12-07.
