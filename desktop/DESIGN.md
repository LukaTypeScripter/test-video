---
name: INVISIBLE LAYER Studio
description: Dense dark desktop workspace that takes a Short from generator to a Private upload; accents only where state lives.
colors:
  midnight: "#080D17"
  deep-navy: "#101B2D"
  panel: "#111D30"
  elevated-panel: "#17263B"
  electric-blue: "#2878FF"
  cyan: "#00D6C9"
  ice-blue: "#9DEBFF"
  white: "#F5F7FF"
  muted: "#9AAAC0"
  border: "#263A55"
  success: "#2ECC8A"
  warning: "#F4B860"
  danger: "#FF657A"
  primary-fill: "color-mix(in srgb, #2878FF 80%, #000)"
  primary-hover: "color-mix(in srgb, #2878FF 90%, #000)"
  well: "color-mix(in oklab, #080D17 70%, #000)"
  line: "color-mix(in oklab, #263A55 70%, #111D30)"
  hover: "color-mix(in oklab, #17263B 70%, #263A55)"
  text-2: "color-mix(in oklab, #F5F7FF 82%, #9AAAC0)"
typography:
  headline:
    fontFamily: "Space Grotesk, Inter, system-ui, sans-serif"
    fontSize: "24px"
    fontWeight: 600
    lineHeight: 1.15
    letterSpacing: "-0.01em"
  title:
    fontFamily: "Space Grotesk, Inter, system-ui, sans-serif"
    fontSize: "15px"
    fontWeight: 600
    lineHeight: 1.3
    letterSpacing: "-0.01em"
  title-sm:
    fontFamily: "Space Grotesk, Inter, system-ui, sans-serif"
    fontSize: "14px"
    fontWeight: 600
    lineHeight: 1.25
  body:
    fontFamily: "Inter, system-ui, sans-serif"
    fontSize: "13.5px"
    fontWeight: 400
    lineHeight: 1.45
    fontFeature: "\"cv11\", \"ss01\", \"tnum\""
  body-sm:
    fontFamily: "Inter, system-ui, sans-serif"
    fontSize: "12.5px"
    fontWeight: 400
    lineHeight: 1.45
  label:
    fontFamily: "Inter, system-ui, sans-serif"
    fontSize: "12.5px"
    fontWeight: 500
    lineHeight: 1.45
  meta:
    fontFamily: "Inter, system-ui, sans-serif"
    fontSize: "12px"
    fontWeight: 400
    lineHeight: 1.45
  mono:
    fontFamily: "IBM Plex Mono, ui-monospace, Consolas, monospace"
    fontSize: "12px"
    fontWeight: 400
    lineHeight: 1.55
    fontFeature: "\"tnum\""
  mono-id:
    fontFamily: "IBM Plex Mono, ui-monospace, Consolas, monospace"
    fontSize: "12px"
    fontWeight: 500
  timecode:
    fontFamily: "IBM Plex Mono, ui-monospace, Consolas, monospace"
    fontSize: "14px"
    fontWeight: 500
    lineHeight: 1.25
  wordmark:
    fontFamily: "Space Grotesk, Inter, system-ui, sans-serif"
    fontSize: "13px"
    fontWeight: 600
    lineHeight: 1.1
    letterSpacing: "0.06em"
rounded:
  hairline: "2px"
  xs: "4px"
  tile: "6px"
  sm: "7px"
  md: "10px"
  lg: "12px"
  round: "50%"
spacing:
  2xs: "4px"
  xs: "6px"
  sm: "8px"
  md: "12px"
  field: "14px"
  lg: "16px"
  screen-gap: "18px"
  xl: "20px"
  screen-x: "32px"
  rail: "232px"
components:
  button:
    backgroundColor: "{colors.elevated-panel}"
    textColor: "{colors.white}"
    rounded: "{rounded.sm}"
    padding: "0 14px"
    height: "34px"
  button-hover:
    backgroundColor: "{colors.hover}"
  button-primary:
    backgroundColor: "{colors.primary-fill}"
    textColor: "{colors.white}"
    rounded: "{rounded.sm}"
    padding: "0 14px"
    height: "34px"
  button-primary-hover:
    backgroundColor: "{colors.primary-hover}"
  button-ghost:
    backgroundColor: "transparent"
    textColor: "{colors.text-2}"
    rounded: "{rounded.sm}"
    padding: "0 14px"
    height: "34px"
  button-ghost-hover:
    backgroundColor: "{colors.elevated-panel}"
    textColor: "{colors.white}"
  button-sm:
    typography: "{typography.body-sm}"
    padding: "0 10px"
    height: "28px"
  icon-button:
    backgroundColor: "transparent"
    textColor: "{colors.muted}"
    rounded: "{rounded.sm}"
    size: "30px"
  icon-button-strong:
    backgroundColor: "{colors.white}"
    textColor: "{colors.midnight}"
    rounded: "{rounded.round}"
    size: "34px"
  input:
    backgroundColor: "{colors.well}"
    textColor: "{colors.white}"
    rounded: "{rounded.sm}"
    padding: "7px 10px"
    height: "34px"
  field-label:
    textColor: "{colors.text-2}"
    typography: "{typography.label}"
  field-hint:
    textColor: "{colors.muted}"
    typography: "{typography.meta}"
  field-error:
    textColor: "{colors.danger}"
    typography: "{typography.meta}"
  panel:
    backgroundColor: "{colors.panel}"
    rounded: "{rounded.md}"
    padding: "14px 16px 16px"
  card:
    backgroundColor: "{colors.panel}"
    rounded: "{rounded.md}"
    padding: "11px 12px 12px"
  badge:
    typography: "{typography.meta}"
    rounded: "{rounded.md}"
    padding: "0 8px"
    height: "20px"
  nav-item:
    backgroundColor: "transparent"
    textColor: "{colors.text-2}"
    rounded: "{rounded.sm}"
    padding: "0 10px"
    height: "36px"
  nav-item-active:
    backgroundColor: "{colors.elevated-panel}"
    textColor: "{colors.white}"
  log:
    backgroundColor: "{colors.well}"
    textColor: "{colors.text-2}"
    typography: "{typography.mono}"
    rounded: "{rounded.sm}"
    padding: "10px 12px"
  dialog:
    backgroundColor: "{colors.elevated-panel}"
    textColor: "{colors.white}"
    rounded: "{rounded.lg}"
    padding: "20px 22px"
    width: "460px"
  station-node:
    backgroundColor: "{colors.midnight}"
    rounded: "{rounded.round}"
    size: "16px"
  station-node-compact:
    size: "8px"
---

# Design System: INVISIBLE LAYER Studio

## Overview

**Creative North Star: "The Lit Track"**

The studio is a night-shift production console for one creator. Everything sits on near-black navy surfaces at low contrast to each other, and colour is spent only where a state lives: a station that is done, a check that warns, a job that is running, the one action that moves a Short on. Read any screen and the lit parts are the facts; the dark parts are furniture. The signature is the station line, a six-node track (Generated, Preview, Final, QA, Approved, Uploaded) whose segments light as the engine's own files confirm each step.

Density is deliberate: 13.5px Inter body, 34px controls, 14 to 18px gaps, a 232px rail and a single main column capped at 1560px. The app is an Operate surface in a single desktop window (minimum 1120 x 720), so it has no hero, no marketing scale and no decorative imagery; the only pictures are the Shorts themselves, shown 9:16 on true black. Type is three faces with fixed jobs: Space Grotesk names things, Inter does the work, IBM Plex Mono carries anything a machine wrote (ids, timecodes, frame counts, file names, logs).

Depth is tonal, not shadowed. Surfaces step from midnight to deep navy to panel to elevated panel, edged by a 1px line that is itself a mix of border and panel. Shadows appear only on things that float (notices, dialog), on the video stage, and on a card being hovered.

**Key Characteristics:**
- Dark, flat, tonal layering; 1px hairline edges everywhere.
- Accent colour is state, never decoration.
- Mono for machine output only; Inter for everything a person reads.
- One signature component: the station line, in full and compact forms.
- 150ms colour transitions, 200 to 250ms for movement and state; all of it collapses under reduced motion.
- Lucide icons only, at 14 to 18px, inheriting text colour.

## Colors

A cold navy-black palette whose brand values come unchanged from the engine's `src/brand/tokens.ts` (spec §2.3), applied at runtime by `desktop/src/brand.ts` as CSS variables, plus five derived mixes the stylesheet computes from them.

### Primary
- **Electric Blue** (`electric-blue`): the active and focus colour. Focus rings (2px outline, 2px offset), focused input borders with a 3px 25% halo, the selected radio and generator tile, the running station, the text selection tint (45%), the Next bar tint (7%) and the native `accent-color`. Never used as a large fill at full strength.
- **Primary Fill** (`primary-fill`, electric blue mixed 80% with black in sRGB): the background of primary buttons and the nav count badge, darkened so white labels clear 4.5:1. Hover lifts it to `primary-hover` (90%).

### Secondary
- **Cyan** (`cyan`): progress and completion. Done stations and their lit track, progress bar fills, the scrubber's played portion, the active tab underline, the active nav icon, the selected state chip, a hovered still's ring, the text caret, the range input accent.

### Tertiary
- **Ice Blue** (`ice-blue`): secondary highlight. Short ids (`S0006`), links, the running station's detail text, info badges and callouts, an engaged player toggle's label, the emphasis inside a confirm box, the strong icon button's hover.

### Status
- **Success** (`success`): passed QA, the engine-idle dot, ready-to-upload lines, the Next bar when the Short is done (6% tint).
- **Warning** (`warning`): warn stations, QA warnings, near-limit counters, warn rows (5% tint).
- **Danger** (`danger`): fail stations, errors, over-limit counters, field errors, danger buttons (30% fill, 50% edge), the safe-area zones, fail rows (6% tint), error notices (10% tint).

### Neutral
- **Midnight** (`midnight`): the app background; the inside of an unreached station node; text on the strong (white) play button.
- **Deep Navy** (`deep-navy`): the rail; the hatched empty poster.
- **Panel** (`panel`): panels, cards, tables, the workflow panel, form sections.
- **Elevated Panel** (`elevated-panel`): default buttons, the active nav item, hovered rows and list items, the on segment, notices, the dialog, the confirm box.
- **Well** (`well`, midnight 70% toward black): every place the creator types or reads machine output: inputs, selects, search, radios, generator tiles, state chips, segmented control trough, logs, the playback-rate select.
- **Border** (`border`): control edges, scrollbar thumbs, unlit track and progress trough, unreached station rings.
- **Line** (`line`, border 70% into panel): the quieter hairline that edges panels, cards, tables, rows, the rail and tab strip. Controls take `border`; containers take `line`.
- **Hover** (`hover`): the hovered default button.
- **White** (`white`): primary text and headings.
- **Text 2** (`text-2`, white 82% toward muted): secondary readable text: field labels, nav items at rest, ghost buttons, h3, log text, next-step lines.
- **Muted** (`muted`): supporting text: meta lines, hints, table headers, timestamps, idle icons, placeholders (85% into well).

### Named Rules
**The State Is The Colour Rule.** Accent hues appear only to report state or to mark the current selection and focus. A surface with nothing happening on it is navy and white.

**The Tone Variable Rule.** Status components (badge, callout, station) set one `--tone` and derive everything from it: text at 92% tone into white, fill at 15% (badge) or 9% (callout), edge at 28% to 35%. Add a status by setting a tone, never by hand-picking a new tint.

**The Tokens Live In The Engine Rule.** Brand values are changed only in `src/brand/tokens.ts`; the `:root` values in `styles.css` are fallbacks until `brand.ts` runs. Derived colours are `color-mix()` over the variables, never new hex.

## Typography

**Headline Font:** Space Grotesk (500, 600; falls back to Inter, system-ui)
**Body Font:** Inter (400, 500, 600; with `cv11` and `ss01`, tabular numbers globally)
**Label/Mono Font:** IBM Plex Mono (400, 500)

All three are self-hosted through `@fontsource` in `desktop/src/main.tsx`; the app makes no font requests.

**Character:** A geometric grotesk that names things, a neutral workhorse sans that carries the work, and a plex mono that marks anything the engine produced. The scale is small and tight because the screens are dense.

### Hierarchy
- **Headline** (Space Grotesk 600, 24px, 1.15, -0.01em, balanced wrap): the screen title (`h1`) and the Short's title. One per screen.
- **Title** (Space Grotesk 600, 15px, 1.3): panel and section headings (`h2`): "Renders", "Upload details", "Timing and sound".
- **Title Small** (Space Grotesk 600, 14px, 1.25): card titles (two-line clamp) and generator tile names.
- **Subheading** (Space Grotesk 500, 13px, `text-2`): `h3` inside panels.
- **Body** (Inter 400, 13.5px, 1.45): everything else; screen subtitles cap at 72ch.
- **Body Small / Label** (Inter 12.5px, 500 for field labels and buttons-sm): field labels, segmented options, back link, small buttons.
- **Meta** (Inter 12px, `muted`): card meta, station detail, hints, errors, table headers.
- **Badge** (Inter 500, 11.5px): badges; safe-zone labels drop to 10.5px.
- **Mono** (IBM Plex Mono 12px, 1.55): logs and text reports.
- **Mono Id** (IBM Plex Mono 500, 12px, `ice-blue`; 13px large): Short ids.
- **Timecode** (IBM Plex Mono 500, 14px); frame count 11.5px muted beneath it.
- **Wordmark** (Space Grotesk 600, 13px, 0.06em tracking): the "INVISIBLE LAYER" name in the rail only.

### Named Rules
**The Machine Wrote It Rule.** IBM Plex Mono is allowed only for values a machine produced or reads back: Short ids, timecodes, frame counts, character and byte counters, file and render names (`final-v001`, `upload.json`), numeric facts (`15.0 s`, `30 fps`, `seed 7`), task meta, segment counts, the playback rate and logs. Labels, sentences, buttons and headings are never mono.

**The Small Scale Rule.** Nothing in the app chrome is larger than 24px. Headings inside panels stay at 15px.

## Layout

A two-column shell: a fixed 232px rail (deep navy, 1px line on its right) and a scrolling main column with a stable scrollbar gutter. Screens sit in a column capped at 1560px, padded 26px top, 32px sides, 48px bottom, with 18px between blocks (the Short screen tightens to 18px top and 14px gaps). Form screens cap their children at 1060px.

The rhythm is small and even: 4px inside lists, 6 to 8px between related controls, 10 to 12px inside panels, 14px between fields, 16px between panels and grid cells, 18 to 20px between major blocks. Panels pad 14px 16px 16px; form sections 16px 18px 18px.

Recurring grids: the library is `auto-fill` cards at minmax(188px, 1fr) with 16px gaps; facts lists at 190px (110px row, 220px wide); stills at 86px; state chips at 70px. Review is the player (width driven by the window height) beside a 320px-minimum side column with 20px gap; Publish is two columns (1.1fr / 1fr); Details two equal columns; Tasks a 280 to 340px list beside a detail panel.

One breakpoint: at 1320px and below, Publish and Details stack to one column, four-field rows become two, and the review side column drops to 280px. The window never goes below 1120 x 720.

## Elevation & Depth

Flat by default, with depth carried by four tonal steps (midnight, deep navy, panel, elevated panel), a darker well for input, and 1px edges. Ring shadows (`0 0 0 1px line`) stand in for borders on images and the brand mark. Real shadows are reserved for floating or lifted things.

### Shadow Vocabulary
- **Card lift** (`box-shadow: 0 10px 24px -12px rgb(0 0 0 / 0.7)` with `translateY(-2px)`): a library card under the pointer only.
- **Notice** (`box-shadow: 0 12px 30px -10px rgb(0 0 0 / 0.8)`): toasts in the bottom-right stack.
- **Dialog** (`box-shadow: 0 24px 60px -16px rgb(0 0 0 / 0.85)`), backdrop `rgb(4 7 13 / 0.72)` with no blur.
- **Video stage** (`box-shadow: 0 0 0 1px line, 0 20px 40px -24px rgb(0 0 0 / 0.9)`): the review player.
- **On segment** (`box-shadow: 0 1px 2px rgb(0 0 0 / 0.35), inset 0 0 0 1px line`): the selected option of a segmented control.
- **Focus halo** (`box-shadow: 0 0 0 3px` electric blue at 25%): focused inputs, selects and prefixed inputs.
- **Running halo** (`box-shadow: inset 0 0 0 2px tone, 0 0 0 4px` electric blue at 25%, pulsing to 7px at 8%): the running station node.

### Named Rules
**The Flat Until It Floats Rule.** Panels, tables and forms never carry a drop shadow. Only what floats (notice, dialog), the video stage and a hovered card do.

**The No Glass Rule.** No `backdrop-filter`, no blur. Translucency is a plain tint over what is behind it (dialog backdrop, player error veil, safe-zone label).

## Shapes

Gently rounded rectangles throughout: 10px for containers (panels, cards, tables, workflow, notices, player stage), 7px for controls (buttons, inputs, selects, nav items, logs, radios, tiles, list items), 12px for the dialog only. Smaller parts step down: 9px segmented trough and brand mark, 6px segments, state chips and stills, 4px safe-zone labels, 2px progress bars and the station track. Badges and the nav count are full pills (10px radius at 20px height). Circles are reserved for the station nodes, the status dot, the strong play button and the scrubber thumb.

Edges are 1px everywhere. The only 2px strokes are indicators: the active tab underline, the station track, station rings and the focus outline. Empty states use a 1px dashed border; empty posters use a fine 135-degree hatch; the safe-area zones use a coarser danger hatch.

## Components

### Buttons
Quiet, compact and square-shouldered; the primary is the only filled colour on a screen.
- **Shape:** 7px radius, 34px tall, 14px side padding, 7px icon gap, Inter 500.
- **Default:** elevated panel with a 1px border; hover to `hover`.
- **Primary:** `primary-fill`, no visible edge, white label; hover to `primary-hover`. One per view, on the action that moves the Short on (New Short, Create and generate, Open Publish).
- **Ghost:** transparent, `text-2`; hover fills elevated panel and turns white.
- **Danger:** danger at 30% into panel with a 50% edge; 40% on hover. Destructive actions only.
- **Small:** 28px tall, 10px padding, 12.5px.
- **Icon button:** 30px square, transparent, muted icon; hover fills elevated panel. **Strong icon button:** a 34px white circle with a midnight icon (play/pause only); hover to ice blue.
- **Disabled:** 45% opacity (icon buttons 40%) and `not-allowed`.
- **Transitions:** background, border and opacity at 150ms on the shared ease.

### Badges
Small rounded pills that report a status in words.
- **Style:** 20px tall, 8px padding, Inter 500 11.5px, full pill. Text is the tone at 92% into white, fill the tone at 15%, an inset 1px edge at 28%.
- **Tones:** success, warning, danger, info (ice blue), neutral (muted). `QaBadge`, `TaskBadge` and `JobBadge` map engine states onto these tones; the badge always says the state in words ("QA passed", "Running", "Not checked").
- **Nav count:** a separate mono 11.5px pill on `primary-fill`.

### Cards / Containers
- **Panel:** panel background, 1px line, 10px radius, 14px 16px 16px padding, 12px internal gap, head row at least 28px tall with actions on the right.
- **Library card:** a 9:16 poster on black (hatched deep navy with a muted note when there is no render), then id and QA badge, a two-line title, a meta line, the compact station line, and a next-step line above a 1px rule. Hover: border to `border`, lift 2px, card shadow; reduced motion keeps the colour change and drops the lift.
- **Callout:** 7px radius, tone at 9% into panel, 1px edge at 35%. Info by default, warning and danger variants.
- **Empty state:** 1px dashed border, 10px radius, left-aligned heading, muted body at 60ch, and the action that fills it.
- **Table:** in a 10px panel wrap; sticky 12px muted headers; 8px 12px cells with 1px line rules; numeric cells right-aligned; hovered and selected rows fill elevated panel; fail and warn rows carry a 6% / 5% tint.

### Inputs / Fields
- **Style:** the well, 1px border, 7px radius, 34px minimum height, 7px 10px padding. Hover moves the border 40% toward muted.
- **Focus:** border turns electric blue with a 3px 25% halo; the mouse-hidden `outline` is replaced, not removed. Search and prefixed inputs show the same on `:focus-within`.
- **Select:** same well, a two-gradient muted chevron 10 to 15px from the right; a 30px small variant.
- **Field (component):** a grid with a 6px gap. The label row (12.5px 500 `text-2`) holds the `<label for>` on the left and an optional aside on the right, usually a mono counter that turns warning near the limit and danger over it. One note slot below: the error (12px danger) replaces the hint (12px muted) and only one is ever shown. The control receives `aria-describedby` pointing to that note and `aria-invalid` while an error stands, so a screen reader hears the label, then the note. An invalid input or select also turns its border toward danger (`[aria-invalid="true"]`, 75% danger over border), so the error does not rest on the text alone.
- **Field groups:** 14px between fields; rows of 2, 3 or 4 equal columns, and an id row of 120px plus two flexible columns.
- **Choice tiles:** radios (34px well pills), generator tiles (well, 12px 14px padding, Space Grotesk name, muted description) and state chips (30px, 6px radius, flag at 55% opacity until chosen). The real input covers the whole tile at zero opacity, so clicks, focus and screen readers land on it, and focus draws the outline on the tile with `:has(input:focus-visible)`. Selected: electric blue edge with a 10 to 12% blue fill (state chips use cyan).
- **Disabled fieldsets** drop their controls to 70% opacity.

### Navigation
- **Rail:** deep navy, 18px 12px 12px padding; the brand mark (34px, 9px radius) and wordmark on top; nav items stacked with 2px gaps; the "now" box at the foot.
- **Nav item:** 36px, 7px radius, Inter 500 `text-2` with a muted lucide icon. Hover: elevated panel, white. Active: elevated panel, white, inset 1px line, and a cyan icon. A primary-fill mono count sits at the right when there is one.
- **Now box:** a panel at the rail's foot. Idle: a 7px success dot and "Engine idle". Busy: the task title, phase, mono meta, a 4px progress bar and a small cancel button.
- **Tabs:** 36px text tabs in muted Inter 500 over a 1px line; hover and active turn white; the active tab adds a 2px cyan underline inset 10px from each side.
- **Segmented control:** a well trough (3px padding, 9px radius, 1px line) with 26px options; the on option is elevated panel with the on-segment shadow; counts in mono.
- **Back link:** muted 12.5px with a chevron, white on hover.

### Station Line (signature)
The Short's workflow as six stations, each state read from the engine's files.
- **Geometry (full):** a six-column grid. Each station stacks a 16px node, a 13px Inter 500 label and a 12px muted detail line (ellipsised), with 6px gaps. The track into each station is a 2px bar with 1px radius, centred on the node, starting 6px after the previous node and stopping 6px before this one.
- **todo:** the node is midnight with a 2px `border` ring; the label is muted; the track is `border`.
- **done:** the node fills cyan with a lucide Check (11px, stroke 3) in midnight; the track into it lights at cyan 60% into border.
- **warn:** the node fills warning with a lucide AlertTriangle (10px, stroke 2.75); track lit at warning 60%; detail text in warning.
- **fail:** the node fills danger with a lucide X (11px, stroke 3); track lit at danger 60%; detail text in danger.
- **running:** a 2px electric-blue ring with a 4px blue halo that breathes to 7px over 1.6s; detail text in ice blue; its track stays unlit until it finishes.
- **Motion:** node fill, ring and track colour change over 250ms on the shared ease; the running pulse stops under reduced motion.
- **Compact form:** 8px nodes, 14px apart, 10px tracks, 1.5px rings, no marks and no pulse (a 3px static halo marks running). Each station carries a `title` and a screen-reader sentence ("QA: needs a look, 1 warning"). Used on library cards and in list rows.
- **Workflow panel:** on the Short screen the line sits in a panel (14px 18px 12px padding) above the Next bar: a 44px row, 1px line above it, holding one sentence in Inter 500 and the primary action. The bar is tinted blue 7% when there is a next step, danger 8% when something must be fixed, and success 6% when the Short is done.

### Logs
- **Style:** the well, 1px line, 7px radius, 10px 12px padding, IBM Plex Mono 12px/1.55 in `text-2`, pre-wrapped with long tokens breaking anywhere. Heights: 260px default, 180px short, 460px tall, or filling its panel (240px minimum).
- **Lines:** stderr lines take danger 70% into white; an empty log shows a muted Inter sentence, not mono.
- **Behaviour:** `role="log"`, focusable, and pinned to the newest line until the creator scrolls up more than 24px; saved reports render in the same frame.

### Review Player
- **Stage:** 9:16 on pure black, 10px radius, the video-stage shadow, height `clamp(380px, 100vh - 432px, 900px)` so the whole frame stays in view; width follows at 9/16. The player itself is focusable (outline offset 4px) and takes Space, arrow-key frame steps.
- **Scrubber:** an 18px hit area over a 4px track, cyan up to the playhead and border after it; a 14px white thumb with a small shadow.
- **Bar:** previous frame, the strong play button, next frame, then the readout on the right: mono timecode 14px over a muted mono frame count. Below: toggles (28px, muted; on: ice-blue text, blue 14% fill, blue 35% edge) for Loop and Safe area, a mono playback-rate select, and mute.
- **Empty and error states:** centred muted text on the stage, with a white 13.5px lead line; the error veils the stage in midnight at 88%.

### Safe-Area Overlay
- The engine's Shorts UI zones (`SHORTS_UI_ZONES`) drawn over the stage when the toggle is on, ignoring the pointer.
- Each zone is a danger hatch (26% / 10% stripes, 6px, 135 degrees) with a 1px inset edge at danger 70%.
- Each zone is named in a 10.5px white label on a midnight 80% chip with a 4px radius, set vertically when the zone is narrower than 30% of the frame.

### Notices and Dialog
- **Notice:** bottom-right stack, up to 420px wide; elevated panel, 1px border, 10px radius, notice shadow, rising 6px and fading in over 200ms. Error notices tint danger 10% with a danger edge. Each closes with an icon button.
- **Dialog:** native `<dialog>`, 460px, elevated panel, 12px radius, 20px 22px padding, a `text-2` body and right-aligned actions 20px below.

### Progress
- **Bar:** 4px, 2px radius, border trough, cyan fill whose width eases over 250ms; the indeterminate form sweeps a 32% segment across in 1.4s. Spinners rotate in 0.9s.

### Browser Surfaces
- **Scrollbars:** 11px, transparent track, `border`-coloured thumb inset by a 3px transparent border, 8px radius; the thumb moves 40% toward muted on hover.
- **Selection:** electric blue at 45% behind white text.
- **Caret:** cyan.
- **Focus ring:** `:focus-visible` draws a 2px electric-blue outline, 2px offset, 4px radius, on every focusable element; tiles draw it on the tile.
- **Native controls:** `color-scheme: dark`, `accent-color` electric blue (range inputs cyan).

### Motion
One easing for everything, `cubic-bezier(0.16, 1, 0.3, 1)`. Colour and border changes run 150ms; card lift and notice entry 200ms; station state and progress width 250ms. Loops are limited to work in progress: the running-station pulse (1.6s), the indeterminate bar (1.4s) and spinners (0.9s). Under `prefers-reduced-motion: reduce` every animation and transition collapses to 0.01ms with a single iteration, and the card lift is removed.

## Do's and Don'ts

### Do:
- **Do** take brand colours and fonts only from `src/brand/tokens.ts` through `brand.ts`, and derive any new shade with `color-mix()` over those variables.
- **Do** put every typed value and every log in the well; edge controls with `border` and containers with `line`.
- **Do** report status through a `--tone`: badge, callout or station, always with the state in words.
- **Do** use IBM Plex Mono only for ids, timecodes, frame counts, counters, file and render names, numeric facts and logs.
- **Do** keep one primary button per view, on the action that moves the Short to its next station.
- **Do** wire every form control through `Field`: a real label, one note (error replaces hint), `aria-describedby` and `aria-invalid`.
- **Do** keep state transitions between 150ms and 250ms on the shared ease, and make every animation stop under reduced motion.
- **Do** use lucide icons at 14 to 18px, inheriting the text colour.
- **Do** show Shorts at 9:16 on pure black.

### Don't:
- **Don't** put eyebrow or kicker labels (small uppercase tracked text) above headings; the only tracked caps in the app is the rail wordmark.
- **Don't** add hero metrics or big-number tiles; counts live in segmented controls, badges and mono meta lines.
- **Don't** use gradient text, decorative gradients or glows; the only gradients are functional (select chevron, scrubber fill, empty-poster and safe-zone hatches).
- **Don't** use glass: no `backdrop-filter`, no blur.
- **Don't** put a coloured side border wider than 1px on a card, row, callout or notice; 2px strokes are for the tab underline, the station track and rings, and focus.
- **Don't** use emoji or glyph characters as icons; use lucide.
- **Don't** drop a shadow on a panel, table or form; depth is tonal.
- **Don't** set anything in the app chrome larger than 24px, or a panel heading larger than 15px.
- **Don't** set sentences, labels or buttons in mono.
