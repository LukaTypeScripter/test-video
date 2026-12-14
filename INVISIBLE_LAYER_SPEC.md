# INVISIBLE LAYER
## Video Studio — Product, Architecture & Execution Specification

**Document type:** Product requirements + technical implementation specification  
**Project:** INVISIBLE LAYER — cinematic technology documentary production studio  
**Primary implementation agent:** Claude Code  
**Status:** Ready for repository audit and phased implementation  
**Target platform:** Local-first desktop/web development environment on Windows  
**Primary output:** Finished YouTube documentaries and vertical Shorts  
**Brand promise:** Technology Explained Beyond the Screen.

> **Amendments (2026-12-07)**
> 1. `ZERO_BUDGET_CONSTRAINT.md`: $0 additional budget and a new build order. It overrides this
>    document on budget, paid providers and build order.
> 2. **Python engine:** Python (managed with uv, tested with pytest) is a core part of the production
>    engine, alongside TypeScript. Python and TypeScript communicate only through typed JSON
>    configuration contracts and generated asset files. Amended sections: §8, §16.1, §16.2, §16.4,
>    §16.5, §21.
> 3. **No Blender (creator decision).** Blender is not used, even though `ZERO_BUDGET_CONSTRAINT.md`
>    lists it as an approved tool. All 3D is built with Three.js / React Three Fiber inside Remotion.
>    Python precomputes geometry, simulations and animation data for those scenes.
> 4. **First product: tech-satisfying Shorts (creator decision).** Satisfying, seamlessly looping 9:16
>    Shorts (15–45 s) built from technology subjects, under the INVISIBLE LAYER brand, with sound
>    synthesized in Python from the animation's own events. They are built before the documentaries,
>    which follow afterwards. See §26.

---

# 0. Instructions to Claude Code

You are implementing a maintainable, local-first production studio for the INVISIBLE LAYER YouTube channel.

This document is the source of truth for product behavior, visual direction, architecture, workflow, and acceptance criteria. Read it completely before making changes.

## Non-negotiable working rules

1. **Audit first. Do not code before the audit is approved.**
2. Inspect the existing repository and environment before choosing an implementation.
3. Do not replace working code or dependencies without a reason documented in the audit.
4. Do not overengineer. No microservices, Kubernetes, Kafka, distributed workers, or elaborate plugin systems in the first version.
5. Build a real video production workflow, not a static dashboard mockup.
6. The application must produce actual playable MP4 files through a real rendering pipeline.
7. Reusable components are encouraged; repetitive, generic videos are not.
8. Use original storytelling and visual direction for every episode.
9. Never invent research, statistics, sources, quotations, or licensing rights.
10. Keep API keys and credentials out of source control.
11. Never upload or publish content without explicit human approval.
12. Every milestone must have working evidence: a test, rendered preview, screenshot, or verified output.
13. Keep the application easy to operate. A creator should not need to understand Remotion internals to produce an episode.
14. Prefer clear, strongly typed, small modules with explicit responsibilities.
15. If a requirement is ambiguous or a major trade-off is involved, document it and ask before committing to a costly or irreversible decision.

## First action

Perform **Phase 0 — Repository Audit only**.

Do not install dependencies, rewrite configuration, create the application, or modify production code until the audit and proposed plan have been presented and approved.

---

# 1. Product vision

Build a private production studio that helps one creator produce high-quality, original, cinematic technology documentaries.

The studio should guide an episode from an idea to a reviewed, rendered, publish-ready set of assets:

**Topic → Research → Fact check → Script → Storyboard → Scenes → Voiceover → Sound design → Preview → Review → Final render → Quality assurance → Shorts → Thumbnail and metadata → Human approval → Publish**

Claude Code is the development and production assistant. The application and its rendering engine perform the actual project management, scene composition, asset handling, rendering, and export.

The final system must not be merely a script generator or a collection of reusable React components. It must create real video files.

## 1.1 Channel identity

- **Name:** INVISIBLE LAYER
- **Tagline:** Technology Explained Beyond the Screen.
- **Audience:** Primarily US viewers interested in AI, computing, internet infrastructure, technology businesses, science, and future technology.
- **Format:** Faceless, cinematic, researched documentaries.
- **Long-form target:** 8–12 minutes initially.
- **Short-form target:** 30–60 seconds.
- **Visual tone:** Premium, cinematic, technical, intelligent, modern, atmospheric.
- **Editorial promise:** Explain the invisible systems, infrastructure, economics, and engineering behind everyday technology.

## 1.2 Content pillars

1. AI and computing
2. Internet and digital infrastructure
3. Technology and business
4. Science and future technology

The channel must not become a feed of interchangeable AI-generated explainers. Each episode needs an original question, a narrative, evidence, and a visual concept.

## 1.3 Product success definition

The first release is successful when a creator can:

- Create an episode from a topic.
- Organize research and sources.
- Write and edit a script.
- Turn the script into a storyboard.
- Assign visual scenes to narration.
- Add or replace voiceover, music, and sound effects.
- Preview the composition.
- Render a valid MP4.
- Review and fix quality issues.
- Create separately composed vertical Shorts.
- Generate thumbnail concepts and publishing metadata.
- Export all episode deliverables in an organized folder.
- Repeat the workflow for another episode without rebuilding the system.

The creator must remain in control of factual accuracy, editorial decisions, and publishing.

---

# 2. Visual direction and reference images

The following images are the visual references for the intended end result. They are **design references**, not exact screenshots of an existing product. Reproduce the visual language and key layout decisions, while ensuring all controls and data are real and functional.

## 2.1 Main Video Studio dashboard reference

![INVISIBLE LAYER Video Studio overview reference](references/video-studio-overview-reference.png)

**Design interpretation:**

- Dark navy application shell.
- Fixed left navigation.
- Branded identity area.
- Large cinematic hero panel.
- Project goal / production status panel.
- Channel identity and brand card.
- Episode preview with cinematic thumbnail.
- Production workflow panel.
- Visual scene library.
- Launch plan and production overview.
- Compact information hierarchy with restrained blue/cyan accents.

Do not copy misleading sample metrics from the image. Use actual project data, empty states, or clearly marked examples.

## 2.2 Channel and complete production system reference

![INVISIBLE LAYER channel and production system reference](references/channel-and-production-system-reference.png)

**Design interpretation:**

- Strong channel brand header.
- Channel overview and content identity.
- Example YouTube channel presentation.
- A cinematic example episode thumbnail.
- Video Studio dashboard preview.
- Clear project structure.
- Visual style guide.
- End-to-end production workflow.
- Phased growth / execution plan.

The application itself should focus on production. Subscriber counts, views, revenue, and analytics must not be fabricated. Integrate YouTube Analytics only in a later phase and only when authorized data access is configured.

## 2.3 Brand design tokens

Use the following starting tokens. Keep them centralized and editable.

| Token | Value | Use |
|---|---|---|
| Midnight | `#080D17` | Main application background |
| Deep navy | `#101B2D` | Sidebar and large panels |
| Panel | `#111D30` | Cards and workspace panels |
| Elevated panel | `#17263B` | Inputs and nested surfaces |
| Electric blue | `#2878FF` | Primary actions and active states |
| Cyan | `#00D6C9` | Highlights and progress accents |
| Ice blue | `#9DEBFF` | Secondary highlights |
| White | `#F5F7FF` | Main text |
| Muted | `#9AAAC0` | Supporting text |
| Border | `#263A55` | Subtle separators |
| Success | `#2ECC8A` | Completed/healthy states |
| Warning | `#F4B860` | Warnings |
| Danger | `#FF657A` | Errors and destructive actions |

### Typography

- Headlines: Space Grotesk or Sora.
- Body: Inter.
- Technical labels, timecodes, IDs: IBM Plex Mono.

Use a consistent type scale. Avoid excessively large headings inside dense workspace screens.

### Visual rules

- Prefer clean spacing and strong alignment.
- Use subtle borders and restrained shadows.
- Use gradients sparingly.
- Avoid glowing every element.
- Avoid excessive glassmorphism.
- Use animation only when it communicates state or provides meaningful feedback.
- Keep content readable at ordinary desktop sizes.
- Support smaller desktop widths without breaking the layout.
- Make loading, empty, error, disabled, and success states intentional.
- Use consistent icons; do not mix random icon styles.
- Ensure keyboard focus is visible.

---

# 3. Product scope

## 3.1 MVP scope

The MVP must include:

1. Dashboard / project overview.
2. Episode creation and management.
3. Research and source management.
4. Script editor.
5. Storyboard editor.
6. Scene library and scene configuration.
7. Asset library.
8. Voiceover and audio track management.
9. Preview and render workflow.
10. Render queue and progress.
11. Quality assurance report.
12. Shorts composition workflow.
13. Thumbnail and metadata workspace.
14. Settings for local paths and optional providers.
15. Documentation and backup/export conventions.

## 3.2 Explicitly out of scope for MVP

Do not implement these until the core workflow is proven:

- Multi-user collaboration.
- Cloud rendering infrastructure.
- Distributed job orchestration.
- Billing and subscription management.
- Public SaaS hosting.
- Complex role-based access control.
- Automatic YouTube publishing.
- Automatic social media publishing.
- Fully autonomous agent swarms.
- An elaborate analytics warehouse.
- Automatic generation of every visual asset without review.

These can be future extensions if real usage justifies them.

---

# 4. Application information architecture

Use a persistent left navigation with the following sections:

1. **Dashboard**
2. **Episodes**
3. **New Episode**
4. **Scene Library**
5. **Assets**
6. **Render Queue**
7. **Brand Kit**
8. **Settings**

Within an episode, provide contextual tabs:

- Overview
- Research
- Script
- Storyboard
- Scenes
- Audio
- Preview
- Exports

Do not make every workflow step a separate top-level navigation item. Keep episode work grouped within the episode.

## 4.1 Dashboard

Purpose: Show what needs attention and provide a clear starting point.

Components:

- Header with brand and current workspace.
- “Create episode” primary action.
- Recent episodes.
- Production status summary.
- Active render jobs.
- Tasks requiring approval.
- Recently used assets.
- Quick links to scene library and brand kit.

Do not display fabricated views, subscribers, revenue, or channel performance.

Useful real metrics:

- Episodes in progress.
- Episodes rendered.
- Failed render jobs.
- Assets awaiting review.
- Research claims awaiting verification.
- Episodes ready for approval.

Empty state should explain how to create the first episode.

## 4.2 Episodes

Provide:

- Search.
- Status filters.
- Sort by updated date / created date.
- Grid and list views.
- Episode title.
- Episode number or identifier.
- Thumbnail.
- Duration target.
- Production status.
- Last updated time.
- Quick actions: open, duplicate, archive, export.

Episode statuses:

- Idea
- Research
- Script
- Storyboard
- Production
- Review
- Ready to export
- Approved
- Published
- Archived
- Blocked

Status changes must be driven by real workflow state, not decorative progress.

## 4.3 New Episode

A short guided creation flow:

1. Topic / working title.
2. Central question.
3. Target audience.
4. Target duration.
5. Format: long-form, Short, or both.
6. Initial creative direction.
7. Create project.

Allow optional fields. Do not make users fill out a long form before they can start.

Create a project from a template, but make the template editable.

## 4.4 Episode overview

Show:

- Title and episode ID.
- Status.
- Central question.
- Target duration.
- Current stage.
- Completion checklist.
- Latest preview.
- Missing requirements.
- Recent activity.
- Next recommended action.

The “next action” must be calculated from actual incomplete workflow requirements.

---

# 5. Research and fact-checking workspace

This is a critical editorial area.

## 5.1 Research records

Each research record should support:

- Claim or finding.
- Source title.
- URL.
- Publisher / organization.
- Author, when available.
- Publication date.
- Access date.
- Relevant excerpt or notes.
- Evidence strength / verification status.
- Script references using the claim.
- Context and caveats.
- Researcher notes.

Suggested verification states:

- Unreviewed
- Needs corroboration
- Verified
- Disputed
- Outdated
- Rejected

## 5.2 Evidence rules

- Never fabricate a URL, publication date, statistic, quotation, or source.
- Distinguish facts from estimates, forecasts, and opinions.
- Record the date and context for changing statistics.
- Prefer primary sources when available.
- Corroborate consequential claims.
- If evidence is weak, label the claim as uncertain or remove it.
- Do not treat AI-generated text as evidence.
- Do not use a source merely because it agrees with the desired narrative.
- Keep source excerpts short and relevant.
- Track licensing separately for media assets.

## 5.3 Research assistance

If web search or research connectors are available, use them through a provider adapter. If they are not configured, clearly show that research needs manual input.

Research output should be a structured draft, never silently treated as verified fact.

The creator must be able to open the original source and inspect it.

## 5.4 Research acceptance criteria

- Every factual claim used in narration has at least one linked source.
- High-impact statistics have context and a date.
- Unsupported claims are visibly flagged.
- Sources remain attached when the script is edited.
- The creator can approve, reject, or revise claims.

---

# 6. Script editor

The script editor is the editorial source of truth.

## 6.1 Script structure

Represent a script as ordered sections and narration blocks.

Each narration block should support:

- Stable block ID.
- Narration text.
- Section / chapter.
- Estimated duration.
- Linked research claims.
- Delivery notes.
- Visual intent.
- Optional on-screen text.
- Status: draft, reviewed, approved.

## 6.2 Editor behavior

- Edit narration inline.
- Reorder sections.
- Add and remove blocks.
- Autosave with visible save status.
- Undo / redo where practical.
- Word count.
- Estimated runtime.
- Readability and repetition warnings.
- Source links beside relevant claims.
- Version history or recoverable revisions.

Do not silently rewrite approved text.

AI suggestions must be visibly separate from the original script and require acceptance.

## 6.3 Storytelling quality checklist

A script should have:

- A compelling opening.
- A central question.
- Clear stakes.
- Logical progression.
- Concrete examples.
- Evidence-backed explanations.
- Narrative transitions.
- A satisfying conclusion.
- No unnecessary repetition.
- No misleading clickbait.

The opening 30 seconds should establish the question and reason to keep watching.

---

# 7. Storyboard and timeline

The storyboard connects narration to visuals.

## 7.1 Storyboard cards

Each card should include:

- Scene ID.
- Linked narration block(s).
- Visual concept.
- Scene type.
- Duration estimate.
- Camera / motion direction.
- On-screen text.
- Required assets.
- Research references, when relevant.
- Production status.

## 7.2 Timeline

Provide a readable horizontal timeline with:

- Narration segments.
- Visual scenes.
- Voiceover track.
- Music track.
- Sound effects.
- Section markers.
- Timecode ruler.

MVP timeline interactions:

- Select a segment.
- Adjust start / duration.
- Reorder scenes.
- Split and join scenes where supported.
- Preview from a selected scene.
- Show overlaps and gaps.
- Snap to useful time increments.

Do not attempt to reproduce a full professional nonlinear editor in the first release. Build the controls required for this documentary workflow.

## 7.3 Synchronization

The timeline must have one authoritative timing model.

Avoid separate, conflicting duration values in multiple places.

When narration timing changes, show which scenes may need adjustment. Do not silently overwrite manually adjusted timing.

---

# 8. Scene engine and visual library

Use Remotion for composition and final rendering.

All 3D is built with **React Three Fiber / Three.js** inside Remotion. Blender is not used.

**Python** handles procedural geometry, physics simulations, mathematical animations, video and audio
automation (batch processing, frame inspection, metadata extraction, QA) and syncing sound effects to
animation events. It runs ahead of the Remotion render and writes data and assets the compositions
consume: per-frame transforms, geometry and event lists.

## 8.1 Scene categories

### Cinematic environments
- Data centers.
- Server rooms.
- Semiconductor facilities.
- Abstract digital spaces.
- City environments.
- Global network environments.

### Technical visualizations
- GPU / CPU concepts.
- Memory and storage.
- Network packets.
- DNS and routing.
- Cloud infrastructure.
- AI training and inference.
- Data flows.
- Distributed systems.

### Data visualizations
- Animated bar charts.
- Line charts.
- Comparisons.
- Timelines.
- Geographic data.
- Financial data.
- Statistical counters.

### Typography
- Opening statements.
- Chapter titles.
- Definitions.
- Statistics.
- Conclusions.

### Transitions
- Camera fly-throughs.
- Match cuts.
- Object transformations.
- Focus transitions.
- Light and atmosphere transitions.

## 8.2 Scene component contract

Every scene should have a clear typed input contract.

Common properties may include:

- Scene identifier.
- Duration in frames.
- Frame rate.
- Title / label.
- Theme.
- Optional source note.
- Scene-specific configuration.

Use Zod schemas for validation at project boundaries.

Do not build a universal schema that tries to describe every possible visual. Use discriminated unions for known scene types and custom React components for unique scenes.

## 8.3 Scene preview

The user should be able to:

- Browse scenes.
- Search and filter by category.
- Preview a scene.
- Duplicate a scene.
- Add a scene to an episode.
- Edit supported properties.
- Replace scene assets.
- Mark a scene as reviewed.

A scene preview must use the real scene component, not a static placeholder pretending to be interactive.

## 8.4 Visual quality

- Prefer intentional camera movement over constant movement.
- Use depth, lighting, composition, and scale to communicate ideas.
- Use motion to explain, not merely decorate.
- Avoid repeated identical backgrounds.
- Avoid generic floating UI panels in every scene.
- Maintain readability and visual hierarchy.
- Use custom scene work when the subject deserves it.

---

# 9. Asset library

The asset library manages all media used by episodes.

## 9.1 Asset types

- Images.
- Video clips.
- Audio.
- Music.
- Sound effects.
- Fonts.
- 3D models.
- Textures.
- Generated assets.
- Project exports.

## 9.2 Asset metadata

Store:

- Asset ID.
- File name.
- File path.
- MIME type.
- Size.
- Duration, when applicable.
- Dimensions, when applicable.
- Source URL / creator.
- License / usage rights.
- Attribution requirement.
- Creation date.
- Episode usage.
- Review status.

## 9.3 Asset rules

- Never assume an asset is licensed for commercial use.
- Keep source and license information.
- Avoid broken external links as runtime dependencies.
- Prefer local copies for approved production assets where permitted.
- Warn when an asset is missing or has unknown rights.
- Do not delete assets still referenced by episodes.
- Support replace / relink operations.

## 9.4 Asset library UI

Provide:

- Grid and list views.
- Search.
- Type filters.
- Episode filters.
- License status.
- Preview.
- Metadata inspector.
- Replace / relink.
- Usage references.

---

# 10. Voiceover and audio workspace

## 10.1 Voiceover

Support:

- Recorded narration.
- Imported narration files.
- Generated narration through an optional provider adapter.
- Multiple takes.
- Replace take.
- Segment-level assignment.
- Timing alignment.
- Voiceover preview.

Do not require a paid voice provider for the core app to function.

Provider credentials must be stored securely and never committed to the repository.

Do not imitate a real person's voice without authorization.

## 10.2 Audio tracks

Support:

- Narration.
- Background music.
- Ambient audio.
- Sound effects.
- Transition sounds.

Track properties:

- Start time.
- Duration.
- Volume.
- Fade in / fade out.
- Trim points.
- Mute / solo for preview.
- Source asset.

## 10.3 Audio quality

- Narration must remain intelligible.
- Music should not overpower narration.
- Support ducking under speech.
- Detect clipping and unexpected silence where practical.
- Keep all audio assets' licensing information.
- Validate final audio stream.

---

# 11. Rendering engine

The system must render real video files.

## 11.1 Initial output presets

### Long-form
- 1920 × 1080.
- 16:9.
- 30 FPS.
- H.264 MP4 as the standard export.
- Configurable quality settings.

### Shorts
- 1080 × 1920.
- 9:16.
- 30 FPS.
- H.264 MP4.
- Separate vertical scene compositions.

Keep frame rate, resolution, codec, and quality configurable.

## 11.2 Render modes

- **Preview:** lower resolution / faster settings for iteration.
- **Standard:** normal final output.
- **High quality:** slower export for demanding episodes.

Do not use maximum quality for every preview.

## 11.3 Render queue

Render queue should show:

- Episode.
- Output preset.
- Status.
- Progress.
- Current stage.
- Start time.
- Elapsed time.
- Output path.
- Error summary.
- Retry action.

Statuses:

- Queued
- Preparing
- Rendering
- Finalizing
- Completed
- Failed
- Cancelled

Do not show fake progress. If the renderer cannot provide exact percentage, show a truthful indeterminate state or stage-based progress.

## 11.4 Failure handling

- Capture useful logs.
- Preserve failed job information.
- Allow retry.
- Avoid overwriting a successful final output without confirmation.
- Validate output file existence and metadata.
- Make temporary files recoverable or clean them safely.
- Do not mark a job complete until validation succeeds.

## 11.5 Rendering architecture

Keep rendering isolated from UI concerns.

The UI submits a validated render job. The renderer reads a project snapshot, resolves assets, renders the composition, and returns a structured result.

Do not let React UI components directly manage low-level FFmpeg process lifecycle.

---

# 12. Preview and review workspace

The review screen is a core part of the product.

It should include:

- Video player.
- Play / pause.
- Timeline scrubber.
- Current timecode.
- Scene list.
- Render preset and resolution.
- Review notes.
- Issue list.
- Approve / request changes.

Review notes should be attachable to a timestamp or scene.

The user must be able to review the actual rendered preview, not only a storyboard.

---

# 13. Quality assurance

Create a QA report for every final render.

## 13.1 Visual checks

- Correct aspect ratio.
- Correct dimensions.
- Correct frame rate.
- No black frames.
- No missing media.
- No unintended clipping.
- No unreadable text.
- No broken transitions.
- No visual placeholders in final output.
- No scene rendering errors.

## 13.2 Audio checks

- Audio stream exists.
- No unexpected silence.
- No clipping where detectable.
- Narration is intelligible.
- Music does not overpower narration.
- Audio duration is consistent with video.

## 13.3 Editorial checks

- Script is approved.
- Required claims have sources.
- Unverified claims are flagged.
- All required scenes are present.
- No placeholder narration.
- No accidental repeated sections.
- Chapter titles and metadata are consistent.

## 13.4 Report

Each QA report should include:

- Passed checks.
- Warnings.
- Failed checks.
- File metadata.
- Render settings.
- Timestamp.
- Tool versions where relevant.

Warnings should not be hidden. The creator can override a warning only with a recorded reason. Hard technical failures should block approval.

---

# 14. Shorts production

Shorts must be composed intentionally for vertical viewing.

## 14.1 Requirements

- 1080 × 1920.
- 9:16.
- 30 FPS.
- 30–60 seconds as a starting target.
- Captions that remain readable on mobile.
- Strong opening.
- One clear idea.
- Independent pacing.

## 14.2 Reframing

Do not simply center-crop the long-form video.

For each Short, allow:

- Scene selection.
- Reordered beats.
- Repositioned subjects.
- Reframed 3D cameras.
- Adjusted graphics.
- Captions.
- Separate voiceover edits.
- Different music and sound design.

## 14.3 Shorts workflow

1. Select a compelling idea from the long-form episode.
2. Create a short standalone script.
3. Select / create appropriate scenes.
4. Compose in 9:16.
5. Preview.
6. Render.
7. Run QA.
8. Export separately.

---

# 15. Thumbnail and publishing workspace

For each episode, prepare:

- At least two thumbnail concepts.
- Title options.
- Description draft.
- Chapters.
- Relevant keywords.
- Source list.
- Pinned comment suggestion.

## 15.1 Thumbnail rules

- One dominant focal point.
- Strong contrast.
- Minimal readable text.
- Clear at small sizes.
- Curiosity without deception.
- Consistent channel identity.
- No fabricated evidence or misleading visual claims.

## 15.2 Publishing approval

Publishing is a human-controlled step.

The MVP should export publishing assets and provide a checklist. YouTube upload integration is optional and must be added only after explicit approval and proper OAuth configuration.

Never automatically publish, schedule, or change a public video without explicit user authorization.

**Creator decision, 2026-12-08:** the YouTube upload integration is approved ("can you upload
videos? act as my YouTube manager" → "yes"). Claude uploads a Short only after the creator has
approved that exact render (recorded with `npm run approve`, quoting the creator) and it passed QA,
and always as **Private**, through the official YouTube Data API with the creator's own OAuth
sign-in (`docs/YOUTUBE_SETUP.md`). Only the creator makes a video public, schedules it or changes
a public video. Claude also writes titles, descriptions, tags and cover images, and reads the
channel's numbers through the YouTube Analytics API.

---

# 16. Suggested technical architecture

The architecture should be selected after the repository audit. The following is a recommended direction, not permission to discard suitable existing code.

## 16.1 Preferred stack

- TypeScript.
- React.
- Remotion.
- Three.js.
- React Three Fiber.
- Drei.
- FFmpeg.
- Zod.
- Node.js for orchestration and local services.
- A lightweight local persistence solution.
- Python 3 (a current CPython version pinned by uv), managed with **uv**.
- pytest for Python tests.
- Audacity for manual audio editing.

| Technology | Responsibility |
|---|---|
| Python | Procedural generation, simulations, animation algorithms, automation |
| Three.js / React Three Fiber | All 3D scenes, rendered inside Remotion |
| React + Remotion | Video composition and timeline rendering |
| TypeScript | Studio application, orchestration and configuration |
| FFmpeg | Video encoding, audio mixing and final assembly |
| Audacity | Manual audio editing |

Use a desktop shell only if the audit proves it is useful. A local web application may be sufficient initially.

## 16.2 Architectural boundaries

Keep these responsibilities separate:

### Application / UI
- Navigation.
- Forms and editors.
- Preview controls.
- Project status.
- User interaction.

### Application services
- Create episode.
- Update script.
- Build storyboard.
- Queue render.
- Run QA.
- Export deliverables.

### Domain
- Episode.
- Script.
- Research claim.
- Source.
- Scene.
- Asset.
- Audio track.
- Render job.
- QA report.

### Infrastructure
- File system.
- Local database, if needed.
- Remotion renderer.
- FFmpeg.
- External provider adapters.
- Logging.

### Video composition
- Remotion compositions.
- Scene components.
- Animation utilities.
- Three.js scenes.
- Audio mixing.

### Python engine
- Procedural geometry.
- Physics simulations.
- Mathematical animations.
- Video automation: batch processing, frame inspection, metadata extraction, media QA.
- Audio automation: syncing sound effects to animation events.

### Contract between TypeScript and Python
- The two runtimes are not tightly coupled. No shared memory, no embedded interpreters, no RPC servers.
- TypeScript orchestrates: it writes a typed JSON job configuration, starts the Python engine as a
  separate process, and reads a typed JSON result plus generated asset files.
- Every configuration and result has a typed, versioned contract that both languages validate.
  The contract has one source of truth; the other language's types are generated from it.

Do not create layers that simply forward calls without adding meaningful boundaries.

## 16.3 Data persistence

Start local-first.

Use structured project files for portable episode content and a lightweight database only where it adds clear value, such as render-job state, asset indexing, or querying across episodes.

A possible model:

- Workspace metadata.
- Episode metadata.
- Script and storyboard documents.
- Asset manifest.
- Render job records.
- QA reports.
- Provider configuration references.

Do not store API secrets in episode JSON files.

## 16.4 Suggested folder structure

Adapt this to the actual repository. Do not force it if the existing architecture has a better equivalent.

```text
invisible-layer/
├── apps/
│   └── studio/
│       ├── src/
│       │   ├── app/
│       │   ├── features/
│       │   │   ├── dashboard/
│       │   │   ├── episodes/
│       │   │   ├── research/
│       │   │   ├── script-editor/
│       │   │   ├── storyboard/
│       │   │   ├── scene-library/
│       │   │   ├── assets/
│       │   │   ├── audio/
│       │   │   ├── rendering/
│       │   │   ├── review/
│       │   │   └── settings/
│       │   ├── components/
│       │   └── styles/
│       └── package.json
│
├── packages/
│   ├── domain/
│   ├── application/
│   ├── persistence/
│   ├── video-engine/
│   ├── scene-library/
│   ├── audio-engine/
│   ├── rendering/
│   ├── media-providers/
│   └── shared/
│
├── episodes/
│   ├── 001-ai-computing/
│   │   ├── episode.json
│   │   ├── research/
│   │   ├── script/
│   │   ├── storyboard/
│   │   ├── scenes/
│   │   ├── assets/
│   │   ├── audio/
│   │   ├── previews/
│   │   ├── output/
│   │   └── qa/
│   └── 002-how-internet-works/
│
├── brand/
│   ├── brand.json
│   ├── fonts/
│   ├── logos/
│   └── templates/
│
├── docs/
│   ├── PROJECT_AUDIT.md
│   ├── IMPLEMENTATION_PLAN.md
│   ├── ARCHITECTURE.md
│   ├── PRODUCTION_WORKFLOW.md
│   ├── VISUAL_STYLE_GUIDE.md
│   ├── RESEARCH_GUIDELINES.md
│   ├── RENDERING_GUIDE.md
│   └── QUALITY_CHECKLIST.md
│
├── contracts/                 # JSON Schemas shared by TypeScript and Python
│
├── engine/                    # Python engine (uv project)
│   ├── pyproject.toml
│   ├── uv.lock
│   ├── src/<engine_package>/  # procedural, simulation, math animation, media, audio, generated contract models
│   └── tests/                 # pytest
│
├── scripts/
├── .env.example
└── README.md
```

## 16.5 Code quality

- Strict TypeScript.
- Avoid `any`.
- Validate external and persisted data at boundaries.
- Use explicit domain types.
- Keep components focused.
- Keep business logic out of UI components.
- Avoid giant files and giant components.
- Avoid unnecessary generic abstractions.
- Use consistent naming.
- Add tests for domain logic and critical workflows.
- Use dependency injection only where it meaningfully improves testability or isolation.
- Keep provider-specific code behind narrow adapters.
- Log actionable errors without leaking credentials.

### Python
- Manage Python, dependencies and the lock file with **uv**. Commit `uv.lock`.
- Type-annotate all Python code and run a strict type checker.
- Lint and format with a single tool.
- Test with **pytest**: generators, simulations and media checks get deterministic tests with fixed seeds.
- Validate every JSON configuration and result at the process boundary with models generated from the
  shared contracts.

---

# 17. Provider integrations

The application must work without every provider configured.

Use optional adapters for:

- Research / web search.
- Voice generation.
- Image generation.
- Video generation.
- Music / sound effects.
- Transcription.
- YouTube publishing, in a later phase.

Each adapter should expose a small, typed contract.

For every provider:

- Show whether it is configured.
- Validate credentials without exposing them.
- Show provider errors clearly.
- Support manual asset import as a fallback.
- Avoid silently switching to a different paid provider.
- Show expected costs before paid generation when the provider supports cost estimation.

Do not hard-code one commercial provider throughout the application.

Do not claim that a provider can perform an operation until it has been configured and tested.

---

# 18. Claude Code operating model

Claude Code should work as the engineering and production operator for this repository.

## 18.1 Responsibilities

Claude Code may:

- Inspect the project.
- Create and modify source files.
- Implement features.
- Run tests and build commands.
- Create episode project files.
- Draft research and scripts.
- Build scenes.
- Run preview renders.
- Inspect logs.
- Fix rendering issues.
- Generate QA reports.
- Prepare export assets.

## 18.2 Approval gates

Require explicit approval before:

- Replacing the architecture.
- Installing expensive or unnecessary services.
- Using a paid provider.
- Spending generation credits.
- Deleting assets or episode data.
- Overwriting final exports.
- Uploading content.
- Publishing or scheduling content.
- Making public channel changes.

## 18.3 Task execution

For each task:

1. Inspect relevant files.
2. State the intended change.
3. Identify risks and affected modules.
4. Implement the smallest complete solution.
5. Run targeted tests.
6. Run relevant build / type checks.
7. Inspect actual output.
8. Update documentation.
9. Report completed work and remaining issues.

Do not claim completion based only on code generation.

---

# 19. First two episodes

## Episode 001 — Why the World Is Running Out of AI Computing Power

**Central question:** What physically limits the growth of artificial intelligence?

Potential narrative:

1. AI requires enormous computing capacity.
2. GPUs are specialized and difficult to manufacture at scale.
3. Data centers require power and cooling.
4. Grid connections and infrastructure take time and investment.
5. The AI supply chain creates economic leverage.
6. What happens if demand continues to grow?

Opening visual concept:

- Darkness.
- Earth from space.
- Data center locations illuminate.
- Camera flies into a server environment.
- Camera approaches a GPU.
- Transition into a technical chip visualization.
- Narration introduces the central question.

Research starting points:

- https://www.iea.org/
- https://www.nvidia.com/
- https://www.energy.gov/
- https://www.annualreports.com/

These are starting points only. Verify each claim and use additional primary sources.

Do not assume that the world is literally running out of compute. Investigate the actual constraints and phrase the final title and argument according to the evidence.

## Episode 002 — What Actually Happens When You Click a Link?

**Central question:** What happens between clicking a link and seeing a website?

Potential narrative:

1. Browser receives the action.
2. DNS resolution.
3. Connection establishment.
4. Network routing.
5. Server processing.
6. Response delivery.
7. Browser rendering.

Visual concept:

- Browser interaction.
- Camera moves into a network.
- DNS lookup visualization.
- Data packets travel across routers.
- Server processes a request.
- Response returns.
- Website renders.

The two episodes must not use the exact same sequence of generic scenes. Each needs a distinct visual treatment.

---

# 20. Implementation phases and gates

## Phase 0 — Audit

Deliver:

- Repository audit.
- Environment report.
- Dependency report.
- Proposed architecture.
- Risk list.
- Implementation plan.
- Cost / provider assumptions.

**Gate:** Present findings and wait for approval.

## Phase 1 — Foundation

Implement:

- Application shell.
- Navigation.
- Brand tokens.
- Episode model.
- Local persistence.
- Episode create / open / edit.
- Basic dashboard.

**Gate:** Create, close, reopen, and edit an episode without data loss.

## Phase 2 — First real video prototype

Build a 60-second prototype with:

- Cinematic data center environment.
- GPU close-up.
- One technical visualization.
- Kinetic typography.
- Voiceover or temporary approved narration.
- Music / sound design placeholder only if clearly marked.
- Actual Remotion render.

**Gate:** Produce a playable MP4 and inspect it. Do not continue to full production until the visual quality is approved.

## Phase 3 — Research and script

Implement source records, claim verification, script editor, and storyboard.

**Gate:** Episode 001 has an approved script and traceable claims.

## Phase 4 — Scene library

Implement a small, useful set of production-quality scenes and scene configuration.

**Gate:** Scenes can be reused and customized without making episodes look identical.

## Phase 5 — Audio and rendering

Implement audio track management, render presets, queue, error handling, and validation.

**Gate:** Produce and validate a complete long-form test video.

## Phase 6 — Episode 001

Produce the first complete documentary.

**Gate:** Human review and approval.

## Phase 7 — Shorts

Create vertical compositions from the episode.

**Gate:** At least one complete, reviewed Short export.

## Phase 8 — Episode 002

Produce a second documentary with a different visual approach.

**Gate:** Confirm the workflow is repeatable.

## Phase 9 — Polish and documentation

Improve usability, resolve high-priority defects, and complete production documentation.

**Gate:** A creator can follow the workflow without needing to understand internal implementation details.

---

# 21. Acceptance criteria

The project is not complete until all relevant criteria are met.

## Product

- [ ] Dashboard shows real project state.
- [ ] Episode can be created, edited, reopened, duplicated, and archived.
- [ ] Research records can be created and linked to claims.
- [ ] Script can be edited and saved.
- [ ] Storyboard scenes can be created and reordered.
- [ ] Scene library previews actual scene components.
- [ ] Assets can be imported and tracked.
- [ ] Voiceover and audio can be assigned.
- [ ] Preview can be rendered.
- [ ] Render queue shows truthful status.
- [ ] Final render can be exported.
- [ ] QA report is generated.
- [ ] Shorts can be separately composed and exported.
- [ ] Thumbnail and metadata workspace exists.
- [ ] Publishing requires human approval.

## Technical

- [ ] Strict TypeScript checks pass.
- [ ] Python type checks, lint and pytest suite pass.
- [ ] TypeScript and Python contract types are generated from the same source and are in sync.
- [ ] Production build succeeds.
- [ ] Critical domain logic has tests.
- [ ] Data survives application restart.
- [ ] Missing assets are detected.
- [ ] Render failures are recoverable.
- [ ] Final output metadata is validated.
- [ ] Secrets are not stored in source control.
- [ ] No fake metrics or fake render progress.
- [ ] Documentation matches actual behavior.

## Visual

- [ ] UI follows the reference images and brand tokens.
- [ ] Desktop layout is coherent and usable.
- [ ] Navigation is consistent.
- [ ] Loading, empty, warning, error, and success states are designed.
- [ ] Typography is consistent.
- [ ] No excessive glow or decorative clutter.
- [ ] Main workflows are usable without developer knowledge.

## Production

- [ ] A complete long-form MP4 has been rendered.
- [ ] The video has been watched and reviewed.
- [ ] Sources are traceable.
- [ ] Voiceover and audio are usable.
- [ ] A vertical Short has been rendered.
- [ ] Export folders are organized.
- [ ] A second episode can reuse the workflow.

---

# 22. Production quality and channel principles

The software should make quality easier, but it cannot guarantee audience growth or monetization.

Editorial principles:

- Original scripts and explanations.
- Original visual compositions.
- Accurate sourcing.
- Clear distinction between fact and speculation.
- No misleading thumbnails or titles.
- Properly licensed media.
- Meaningful variation between episodes.
- No mass-produced repetitive videos.
- Human review before publication.

Track performance only from actual YouTube Analytics data when connected. Do not invent CTR, retention, views, subscribers, revenue, or monetization status.

---

# 23. Suggested production metrics

Track actual workflow metrics:

- Time spent researching.
- Time spent scripting.
- Time spent producing scenes.
- Render duration.
- Number of render retries.
- Number of QA issues.
- Time from topic to final export.
- Number of reusable scenes used.
- Number of custom scenes created.

After publication, optionally track real channel metrics:

- Impressions.
- Click-through rate.
- Average view duration.
- Average percentage viewed.
- First 30-second retention.
- Returning viewers.
- Subscribers gained.
- Traffic sources.

Do not optimize for a single benchmark without considering traffic source, sample size, topic, and audience.

---

# 24. Final operating experience

The intended creator experience should be simple:

1. Open INVISIBLE LAYER Studio.
2. Click **New Episode**.
3. Enter a topic and central question.
4. Generate a research draft.
5. Review and verify sources.
6. Draft and approve the script.
7. Generate and edit the storyboard.
8. Create or select scenes.
9. Add voiceover and audio.
10. Render a preview.
11. Review and request changes.
12. Render the final video.
13. Run QA.
14. Create Shorts and thumbnail concepts.
15. Approve and export the publishing package.

The creator should not have to manually run a collection of unrelated scripts or edit JSON by hand during normal use.

Advanced controls may exist, but the default workflow must be approachable.

---

# 25. First Claude Code instruction

After placing this document at the repository root as `INVISIBLE_LAYER_SPEC.md`, give Claude Code this instruction:

> Read `INVISIBLE_LAYER_SPEC.md` completely. Do not implement anything yet. Perform Phase 0 only. Inspect the existing repository, runtime environment, dependencies, rendering capabilities, and assets. Create `docs/PROJECT_AUDIT.md`, `docs/IMPLEMENTATION_PLAN.md`, and `docs/ARCHITECTURE.md`. Identify which parts of the specification are already supported, which need implementation, and which assumptions need validation. Include a phased plan, risks, and any required provider credentials or paid services. Do not install packages or modify application code. Present your findings and wait for my approval.

After reviewing and approving the audit, proceed one phase at a time.

**The ultimate deliverable is a working, local-first documentary production studio that can turn an approved topic into actual, reviewed, export-ready video files — not just a mockup, a script, or a video template.**

---

# 26. Tech-satisfying Shorts (amendment 4)

## 26.1 Concept

Satisfying, looping visual pieces whose subjects come from technology: algorithms, networks, hardware
and data. Each one shows a process completing with precision, and it is accurate about what it shows.
They are the channel's first product and are built before the documentaries.

## 26.2 Requirements

- 1080 × 1920, 9:16, 30 fps by default (configurable), H.264 MP4.
- 15–45 seconds.
- **Seamless loop:** the last frame flows into the first, and the audio loops without a click or gap.
- Motion starts at frame 0. No intro card, no logo sting before the action.
- **Sound is synthesized in Python** from the animation's own events (impacts, swaps, fits, arrivals), so
  sync is exact and the audio is original. A licensed music bed (YouTube Audio Library) is optional, with
  its license recorded.
- The main action stays clear of the Shorts interface overlays.
- Visuals are original: Python and Three.js / Remotion. No Blender, no AI-generated video.
- Every on-screen label or caption claim is accurate (for example, an algorithm's name and behavior).
- Each Short is meaningfully different. A new seed on the same generator is not a new video. Avoid
  mass-produced repetition (§22); YouTube's monetization policies exclude mass-produced or repetitive
  content.

## 26.3 Generators

A generator is a reusable, parametric pair: a Python module that produces motion data, events and sound,
and a Remotion / Three.js renderer that draws it. Generators are deterministic: the same configuration,
seed and engine version produce identical output.

## 26.4 Workflow

Choose generator and parameters → generate → preview → review → final render → QA (including loop seam
and sound checks) → publishing package (title, description, tags, cover) → creator approval →
Claude uploads as **Private** (or the creator uploads by hand) → **the creator makes it public** →
real performance numbers recorded from YouTube Analytics or Studio.

## 26.5 Virality

No tool can guarantee that a video goes viral. The engine is designed around the genre's known levers:
motion from the first frame, a satisfying completion, exact sound sync, clean high-contrast composition
and a perfect loop. Real performance is then measured and used to decide what to make next.
Performance metrics are never estimated or fabricated.
