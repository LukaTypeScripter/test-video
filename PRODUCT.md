# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

The studio is a Tauri 2 desktop app for Windows (`desktop/`): a WebView2 window over the engine, so its
design language is web, built for a single desktop window (smallest 1120 × 720).

## Users

One creator, the owner of the INVISIBLE LAYER YouTube channel, working on their own Windows machine with
Claude Code as development and production assistant. They make, review, approve and publish a Short a
day, in weekly batches, and decide everything that reaches the channel.

## Product Purpose

INVISIBLE LAYER Studio is the desktop editor over the INVISIBLE LAYER engine: it takes a Short from a
generator and its settings to a reviewed, QA-checked, approved and uploaded video, without the command
line. It drives the engine's own scripts (make-short, render, qa, still, approve, youtube, doctor) and
reads the files they write; it adds no second source of truth. Success: the creator runs the whole
Shorts workflow (spec §26.4) from the app and can trust every status it shows.

## Positioning

Every state the studio shows comes from the engine's own files and checks (short.json, render job
records, QA reports, upload gates), so a status can never run ahead of the real video. The videos are
original, deterministic generators (Python physics and synthesized sound, Remotion and Three.js
pictures), reviewed as seamless 9:16 loops.

## Operating Context

- Workflow: choose generator and parameters → generate → preview render → review → final render → QA
  (21 checks including loop seam and loudness) → publishing package → creator approval → upload as
  Private → the creator makes it public in YouTube Studio.
- Renders take tens of seconds to minutes; generation can take over a minute on this machine. Long work
  runs in a queue with real progress and logs.
- Files are the database: each Short is a folder under `shorts/` on drive E.

## Capabilities and Constraints

- First version covers Shorts only (creator, 2026-12-14). Documentary episodes, research, script and
  storyboard come later, when the engine has them; no mock screens before then.
- Approval is recorded only on the creator's word, in their words; uploads are always Private and pass
  the engine's gates (approved render, non-failing QA for that exact file, madeForKids set by the creator,
  no "made by code or AI" wording, not uploaded before). Only the creator makes a video public.
- $0 budget: local, free tools only. No fabricated metrics: views and other numbers appear only from
  YouTube Analytics or Studio.

## Brand Commitments

- Name INVISIBLE LAYER; tagline "Technology Explained Beyond the Screen."
- Brand tokens in `src/brand/tokens.ts` (spec §2.3): Midnight, Deep navy, Panel, Elevated panel, Electric
  blue, Cyan, Ice blue, White, Muted, Border, Success, Warning, Danger.
- Type (spec §2.3): Space Grotesk headlines, Inter body, IBM Plex Mono for technical labels, timecodes
  and IDs.
- Visual rules (spec §2.3): clean spacing, subtle borders, restrained shadows, few gradients, no glow on
  every element, motion only for state, visible keyboard focus, intentional loading/empty/error states.
- The logo concept in `references/` has unknown rights and is not used; the app icon is original.

## Evidence on Hand

- Real Shorts S0000–S0006 in `shorts/` with renders, QA reports, job records and upload records.
- No channel analytics are stored in the app; none may be shown unless read from YouTube.

## Product Principles

1. The engine's files are the truth; the studio shows them and never invents state or progress.
2. The creator stays in control: approval and publishing are explicit, gated and in their words.
3. Review the real video: the rendered loop, not a storyboard, is what gets judged.
4. Long work is visible: queued, running, cancellable, with its log one click away.
5. Build only what the real workflow uses.
