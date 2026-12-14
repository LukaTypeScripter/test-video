# Implementation Plan and Checklist

**Status:** Proposed (Phase 0). Nothing below Step 1 starts until the creator approves.
**Order:** tech-satisfying Shorts first (creator decision, 2026-12-07), then the documentary track in the
order set by `ZERO_BUDGET_CONSTRAINT.md`, then studio management.
**Rules:** one step at a time; focused tasks; each task is verified (tests, type checks, a real render or
QA report) before it is committed; `PROJECT_STATE.md` is updated at the end of every task; no parallel
agent teams; no worktrees.

Legend: `[ ]` to do · `[x]` done · `[~]` in progress · `[-]` dropped (with reason)

---

## Overview

| Step | Goal | Gate (evidence the creator checks) |
|---|---|---|
| 1 | Audit | Creator approves the audit, plan and installs |
| 2 | Foundation: Remotion + Python engine + contracts + sound synthesis + render + QA | A 3-second looping 9:16 smoke Short plays, loops cleanly and passes QA; measurements recorded |
| 3 | Three production-quality satisfying generators | Creator approves the look and sound of each generator |
| 4 | First batch of Shorts | Six reviewed, approved Shorts with publishing packages; creator uploads |
| 5 | Iterate from real performance | Decisions written down from real numbers |
| 6 | Documentary foundation: scenes and a 60-second prototype with recorded narration | Creator approves the prototype's visual quality |
| 7 | Episode 001 and its Shorts | Creator approves the complete documentary |
| 8 | Episode 002 with a distinct look | Workflow proven repeatable |
| 9 | Studio management UI, from the friction log | Spec §21 acceptance review |

---

## Step 1 — Audit

- [x] Read the spec, the zero-budget constraint and the reference images
- [x] Inspect the repository (empty) and move the project to `E:\engine-editor` (creator request)
- [x] Environment, hardware and disk report
- [x] Current package versions (npm, PyPI) and licenses
- [x] Record creator decisions: Python engine, no Blender, satisfying Shorts first, synthesized sound
- [x] Amend the project's copy of the spec (amendments 2–4, §26)
- [x] `docs/PROJECT_AUDIT.md`, `docs/ARCHITECTURE.md`, this plan, `PROJECT_STATE.md`
- [ ] **Gate:** creator approves the audit, the plan, the installs and the git choice

---

## Step 2 — Foundation

Branch `step-2-foundation`. Installs need approval at the Step 1 gate.

### 2A. Setup

- [x] 2.1 `git init` on `main`; `.gitignore` (node_modules, `.cache`, renders, generated media, `tools.json`, `.env*`); commit the Phase 0 docs; create the step branch
- [x] 2.2 `.cache/` folders; `.npmrc` cache on E; `scripts/lib/env.ts` sets `TEMP`, `TMP`, `UV_CACHE_DIR` and `UV_PYTHON_INSTALL_DIR` for every child process
- [x] 2.3 Record C and E free space. Install a portable FFmpeg to `E:\Apps\ffmpeg` and uv to `E:\Apps\uv`. Write `tools.json`.
- [x] 2.4 `npm install` with exact pins; make sure Chrome Headless Shell is downloaded; check C free space again
- [x] 2.5 `uv` project in `engine/`: managed Python on E, pinned dependencies, `uv.lock`; check C free space again
  (installed by `npm run setup:engine`: curl + SHA-256 check + offline uv install, because uv's own downloads stall here)
- [x] 2.6 `npm run doctor`: tool paths and versions, free space, no caches on C
  (all checks pass except free space on C, 18.7–19.7 GB against the 20 GB floor; the drop is outside this project)

**Evidence:** `doctor` output; C free space unchanged within noise.

### 2B. Contracts

- [x] 2.7 Zod contracts: `GeneratorJob`, `GeneratorResult`, `SoundEvent`, `MediaQaJob`, `MediaQaResult`
- [x] 2.8 `npm run contracts`: JSON Schemas and generated Pydantic models; `--check` mode
- [x] 2.9 Shared fixtures validated by Vitest and pytest

**Evidence:** both test suites green; `contracts --check` clean.

### 2C. Python engine

- [x] 2.10 Package skeleton: `cli.py`, `io/` (motion writer, hashing), logging; pytest, mypy strict and ruff green
- [x] 2.11 Sound synthesis v0: click, tick and chime voices; event → stem; circular wrap; peak guard; tests
  (peak only: the smoke Short measures −20.2 LUFS against −14; loudness normalization moves to Step 3)
- [x] 2.12 Smoke generator "orbit grid": N objects on closed paths, loop closure asserted, a tick per crossing

**Evidence:** pytest report; `audio.wav` from the smoke generator.

### 2D. Composition, render and QA

- [ ] 2.13 Brand tokens and local fonts
  (tokens done; fonts deferred until a composition shows text — the smoke Short has none)
- [ ] 2.14 `SatisfyingShort` composition: loads the result, draws instanced meshes from `motion.bin`, plays `audio.wav`, uses `calculateMetadata()` for length, and shows the safe-area guide in Studio only
  (verified by three smoke renders; the Studio launch is not yet verified)
- [ ] 2.15 Render pipeline: presets, job records, real progress, ffprobe validation, versioned finals, retry, cancel
  (verified by the smoke test: standard preset, job records, progress, probe validation, versioned final;
  not yet exercised: the `render` command, preview preset, `--retry` and Ctrl+C cancel)
- [x] 2.16 Media QA v0 in Python: technical, `blackdetect`, `freezedetect`, `silencedetect`, peak, `ebur128`, loop seam; tested against deliberately broken fixtures
  (broken inputs are synthetic probe data, frames and samples in `test_checks.py`, not encoded files)
- [ ] 2.17 Decide how generated files reach the renderer (public folder vs local file server) from a measurement
  (decided and working: a local read-only file server; no comparative measurement against copying into `public/` was made)
- [ ] 2.18 Measurements: ms/frame at 540×960 and 1080×1920 with 100 / 1,000 / 10,000 instances; 30 vs 60 fps cost; disk per Short. Record them in `PROJECT_STATE.md`.
- [x] 2.19 `npm run smoke`: generate → render → QA, end to end

**Gate:** the creator watches the smoke Short on loop and reads its QA report and the measurements.

---

## Step 3 — Three satisfying generators

Proposed concepts. The creator confirms or swaps them at the Step 2 gate.

| Generator | What you see | What you hear | How it loops | What varies between Shorts |
|---|---|---|---|---|
| **Sorting Machine** | Glowing chips on a circuit board sort themselves: comparisons light up, swaps glide and click into place, and a final sweep lights the sorted row | Pitch follows each chip's value on a pentatonic scale; a click on each swap; an ascending chime on the final sweep | Sorted row → scatter back to the opening shuffle | Algorithm (insertion, merge, quick, heap, radix, bitonic, shell…), count, chip type, palette, camera |
| **Packet Flow** | Light packets travel through a router mesh, split and merge, fill buffers exactly, and set off chain reactions across nodes | A tick at each node hit; a chime when a buffer fills; density sets the rhythm | Periodic steady-state flow whose period divides the duration | Topology (grid, ring, tree, fat-tree), rates, packet shape, palette |
| **Chip Assembly** | Chiplets, memory stacks and server blades slide into exact slots, cores light up in waves, cables route and snap into ports | A thock on each fit, a click on each snap, rising tones as the cores wake | Assembled → mirrored disassembly | Layout (packing or tessellation), part types, choreography style |

Per generator:

- [ ] Python generator with tests (determinism, loop closure, event ordering)
- [ ] React Three Fiber renderer with materials, lighting and camera
- [ ] Sound design pass (voices, mapping, mix)
- [ ] A sandbox composition in Remotion Studio with prop editing
- [ ] Two contrasting 20-second previews that look clearly different
- [ ] QA passes

Order: Sorting Machine → Packet Flow → Chip Assembly, each reviewed before the next starts.

**Creator decisions, 2026-12-08:** "create more satisfying video for youtube" started Step 3 with
the Sorting Machine. The creator then pointed to two reference videos, "14 Oddly Satisfying 2D
Simulations | 8 Minutes of Pure Satisfaction" (channel 2D Satisfy) and "A ball from 1 to 1,000,000
When will it reach 1,000,000?" (channel 2D Satisfying), and chose "finish sorting, then sims": the
next generator family is **2D physics simulations**, ahead of Packet Flow and Chip Assembly. Only the
titles and channel names of the references could be read (oEmbed); the videos were not watched.

### 3A. Sorting Machine (built 2026-12-08)

- [x] Python generator with tests: bitonic network (sorts every 0-1 input up to 16 and every
  permutation of 8), determinism, exact loop closure, event ordering, counter, crescendo
- [x] React Three Fiber renderer: lit chips with additive glow halos, scanline, camera rig, circuit
  board, flash, vignette; a swap counter in the brand fonts (taken from the counter reference)
- [x] Sound design pass: wood strikes pitched by value, quiet checks, crescendo into the payoff,
  sweep run, chord loudest (measured with a short-term level map)
- [ ] A sandbox composition in Remotion Studio with prop editing (`npm run still` is used instead
  for look checks)
- [ ] Two contrasting 20-second previews that look clearly different (one so far: S0002)
- [x] QA passes: S0002 `final-v002.mp4`, 21 of 21 (see `PROJECT_STATE.md`)

### 3B. 2D physics simulations: Escape Rings (built 2026-12-08)

**Research, 2026-12-08** (creator: "research the internet, see which satisfying video has the most
views, and let's copy that style"). No ranked list of most-viewed satisfying videos exists in the
results. The best-documented hit format in 2D satisfying sims is "will the ball escape?": a ball
bouncing in spinning rings with gaps, notes on each bounce. Know Your Meme traces it to YouTube
Shorts, November 2023; search summaries report one video at about 67 million views in four months
and a Short at about 4.4 million in three. Second-hand figures: the pages and YouTube's view counts
could not be fetched. Other formats found: marble races (Jelle's Marble Runs, about 1.5 million
subscribers), weapon-ball battles (2025), brick-breaker sims. The style is copied, not any video:
own physics, look and melody; no copied songs, characters or branding. Familiar public-domain
melodies (the trend's other hook) would need chromatic notes in the sound contract: not done.

- [x] Python generator with tests: fixed-step physics with exact contact, seeded search for a
  throw that fills the loop (hook escape in 0.6–2.4 s, even spacing), exact loop closure
- [x] 2D renderer: canvas neon rings, shards, streaked ball, bounce counter with a pip per ring
- [x] Sound design pass: bounce melody climbing an octave, break strikes, chord at the last escape,
  rising run as the rings redraw; level map checked (S0003)
- [ ] A sandbox composition in Remotion Studio with prop editing (stills used instead)
- [ ] Two contrasting previews (one so far: S0003)
- [x] QA passes: S0003 `final-v001.mp4`, 21 of 21 on the first render (see `PROJECT_STATE.md`)

**Gate:** the creator approves look and sound for each generator.

---

## Step 4 — First batch of Shorts

- [ ] 4.1 Plan six Shorts (two per generator), each with a variation note
- [ ] 4.2 Final renders, 15–45 s, `standard` preset
- [ ] 4.3 QA passes; any warning override recorded with a reason
- [ ] 4.4 Creator review; notes addressed
- [ ] 4.5 Publishing package per Short (three titles, description, hashtags, pinned comment)
- [ ] 4.6 Creator approval recorded by the creator
- [ ] 4.7 The creator uploads manually. Claude Code never uploads.
- [ ] 4.8 Start a friction log (`docs/FRICTION_LOG.md`) for the Step 9 UI decisions
- [ ] 4.9 Write `docs/PRODUCTION_WORKFLOW.md` and `docs/QUALITY_CHECKLIST.md` as they actually work

**Gate:** six approved Shorts exported.

---

## Step 5 — Iterate from real performance

- [ ] 5.1 After the creator records real numbers from YouTube Studio, compare generators and treatments
- [ ] 5.2 Write the decisions down: what to make more of, what to change, what to drop
- [ ] 5.3 Improve generators, or add a new one only if it is meaningfully different
- [ ] 5.4 Keep checking for repetition: a new seed is not a new video

**Gate:** a written decision based on real data. No estimated numbers.

---

## Step 6 — Documentary foundation

- [ ] 6.1 Install Audacity to `E:\Apps\audacity` (free; ask first)
- [ ] 6.2 Domain for episodes: episode, timeline, research and asset manifest schemas; timeline validation; tests
- [ ] 6.3 `Episode` (16:9) and `Short` (9:16) compositions driven by a timeline
- [ ] 6.4 Three documentary scenes: data-center environment, GPU / chip technical visualization, kinetic typography
- [ ] 6.5 Narration workflow: Audacity recording, label track, `import-labels`
- [ ] 6.6 60-second Episode 001 cold open. The creator records narration; claims are sourced or phrased as non-factual.
- [ ] 6.7 Measure the render time and extrapolate to 10 minutes

**Gate:** the creator approves the prototype's visual quality.

---

## Step 7 — Episode 001

- [ ] 7.1 Research: sources and claims with verification states, all drafted as *Unreviewed*; the creator verifies
- [ ] 7.2 Script with block IDs and claim links; creator approval
- [ ] 7.3 Storyboard and timeline for 8–12 minutes; custom scenes where the subject deserves them
- [ ] 7.4 Narration, sound design (synthesized and/or licensed), optional music bed
- [ ] 7.5 Preview → review → final; full QA including editorial checks
- [ ] 7.6 Thumbnails (two or more concepts) and publishing package
- [ ] 7.7 At least one documentary Short, re-framed for vertical
- [ ] 7.8 Write `docs/RESEARCH_GUIDELINES.md` and `docs/RENDERING_GUIDE.md`

**Gate:** the creator approves the complete documentary.

---

## Step 8 — Episode 002

- [ ] 8.1 "What actually happens when you click a link?" with a visual treatment distinct from Episode 001
- [ ] 8.2 Same workflow; note the friction

**Gate:** the workflow is repeatable without new infrastructure.

---

## Step 9 — Studio management UI

- [x] 9.1 First screens chosen by the creator (2026-12-14): the Shorts workflow (library, New Short, review player, QA, renders, publish with the gates, tasks, system)
- [x] 9.2 Desktop app (Tauri 2) per `ARCHITECTURE.md` §16, in `desktop/`; dev run `npm run desktop`, installer `npm run desktop:build`
- [ ] 9.3 Run the spec §21 acceptance review
- [ ] 9.4 Documentary screens, once the documentary track starts

---

## Cross-cutting

- [ ] After every task: tests, type checks and lint pass → commit (Conventional Commits) → update `PROJECT_STATE.md`
- [ ] After every install: check C free space
- [ ] Each new generated or imported media file gets a manifest entry with its source and license
- [ ] Never: paid APIs, uploads, approvals on the creator's behalf, or estimated metrics

---

## Costs

| Item | Cost |
|---|---|
| Remotion (individual Free License) | $0 |
| Node, TypeScript, React, Three.js, Zod, Vitest | $0 |
| Python, uv, NumPy, SciPy, Pydantic, Pillow, pytest, mypy, Ruff | $0 |
| FFmpeg, Audacity, OBS Studio, Kdenlive (optional) | $0 |
| Synthesized sound | $0 |
| YouTube Audio Library (optional) | $0 |
| Claude Code subscription | Already paid |
| **Additional total** | **$0** |
