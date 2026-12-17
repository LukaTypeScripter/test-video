# Project State

**Last updated:** 2026-12-17
**Current step:** 3 — Satisfying generators. Newest format: car survival (`car-survival`), on
branch `feat/car-survival` (commits `e8129ac`, `ee1abd0`), branched from `feat/glass-count`.
**Next action:** the creator reviews S0008 `cars-4` (`shorts/S0008-cars-4/output/final-v001.mp4`,
QA pass). Nothing is approved or uploaded until the creator says so. S0007 (`I-5oKELSNUs`) was
scheduled by the creator for 2026-12-16 06:00 UTC; whether it went live has not been checked since.
Once it is live, pin its drafted comment. S0005 and S0006 comments still need pinning by the
creator. Run `npm run youtube -- stats --record` once YouTube Analytics has rows (none on 2026-12-15).

## Car survival and S0008 (2026-12-17, branch `feat/car-survival`)

The creator asked for car content: "get creative and create that kind of content, research and
makle hybrid out of it, new style and everything". The research (`docs/RESEARCH_2026-12-17.md`)
found "which car survives?" Shorts at 10K–161K views in one to two days, while "how many balls
until…" copies and hydraulic-press clips sit near 1K. The hybrid keeps our clean simulation style
and scoreboard and asks the car question.

- Generator `car-survival` (`engine/src/invisible_engine/generators/car_survival.py`, scene in
  `src/generators/car-survival/`): two to four generic soft-body cars (hatchback, sedan, sports,
  pickup, SUV, minivan; no brands) in neon bays under the same steel-ball drops, heavier at 12 s,
  22 s and 32 s of simulation. Windows crack and burst; a car is out when its roof reaches a crush
  line chosen so knockouts are at least 4 s apart, each slowed down. The survivor card comes 1.4 s
  after the last knockout; 4 s later the fight rewinds to new cars, so the loop closes exactly.
- Tuning: the pickup first won every seed (its short cabin took few hits). It is now a crew cab
  with stiffness 0.8, builds vary ±15% by seed, and retries re-roll the drop pattern. Over twelve
  seeds while tuning: pickup 6, minivan 4, hatchback 2. The sports car was always out first; that is
  still to fix.
- The bays end at 0.80 of the height, clear of the caption, and stay left of the Shorts button rail
  (the safe-area guide shows it).
- Desktop: the New Short form offers "Car survival" first, with a picker for two to four cars.
- S0008 `cars-4`: pickup, sports car, minivan, hatchback; seed 12, 60 s, metal sound. Sports car
  out at 23.8 s (49 balls), hatchback at 33.1 s (65), pickup at 42.4 s (82); the minivan survives
  82 balls with its last sliver of health. Rewind from 47.8 s. `final-v001.mp4` (standard preset):
  QA pass on all 21 checks, -14.0 LUFS, loop seam 0.32 of a typical frame step.
- Suggested for the upload, if approved: title "Which Car Survives? 🚗 4 Cars vs Steel Balls";
  pinned comment "Which car did you pick? 👇 No rewinding."; the description asks for picks and
  keeps the winner out.
- The 3-week test agreed on 2026-12-15 was about "how many … until it breaks" Shorts. Car
  survival is a second arm, judged by the same rule: 48 h, "viewed vs swiped away", against the
  S0005/S0006 baseline and S0007.

## S0007 uploaded (2026-12-15)

- Stats at 11:41 UTC: S0005 1,108 views and 3 likes, S0006 446 views (public). YouTube Analytics had
  no rows yet, so `stats --record` saved nothing, though it still printed "Recorded" (to fix).
- Creator asked how to find the niche. Claude proposed a 3-week test: no more state races; 3–4
  "how many … until it breaks" Shorts with different objects; one a day at a fixed time; judge each
  at 48 h by "viewed vs. swiped away" against the S0005/S0006 baseline; rule agreed before looking.
- Creator: "looks good schadule it in youtube shorts, with proer comments and propper title".
  Approved `final-v002.mp4` with `npm run approve` (QA pass). `upload.json`: "How Many Marbles Until
  the Glass Breaks? 🫙 All 50 States", category 24, 10 tags, not made for kids (as for S0005 and S0006),
  no cover; the description asks "What number did you guess? Comment it below!" and keeps the answer
  out. Uploaded by API in 17.9 s as Private: video `I-5oKELSNUs`; `stats` lists it private.
- Not scheduled: the connected Chrome is signed in to a Google account whose only channel is a
  personal one (Studio: "you don't have permission to view this page"), and the uploader's scopes
  (`youtube.upload`, `youtube.readonly`, `yt-analytics.readonly`) cannot set `publishAt`. Scheduling
  by API needs the `youtube` scope (one new sign-in by the creator) and a `schedule` command.
- Pinned comment drafted for when it is live: "What number did you guess? 👇 No rewinding."

## Glass count and S0007 (2026-12-14, branch `feat/glass-count`)

The research (`docs/RESEARCH_2026-12-14.md`) found "how many … until it breaks" Shorts at 40K–1M
views while state races sit near 1K. The creator chose "how many marbles until the glass breaks?"
at about 60 s, with a counter, a glass-strength bar and the question on screen from the first frame.

- Generator `glass-count` (`engine/src/invisible_engine/generators/glass_count.py`, scene in
  `src/generators/glass-count/`): state marbles drop one at a time from a sweeping dropper into a jar
  with a glass floor. Every hard hit cracks the pane, directly or through the pile, and bears harder
  the more marbles lie on it. The drop pace and sweep are seeded, so the count differs by seed
  (seeds 1–6 gave 30–41). The glass's strength is set from a first run so it gives way on one landing
  in a window ending 8.5 s before the end; a second run breaks it on exactly that landing.
  Slow motion on the breaking marble, shatter, the pile pours out, the answer card ("IT BROKE ON
  MARBLE 37 · OKLAHOMA DID IT · DID YOU GUESS RIGHT?"), then the glass mends and the counter returns
  to 0, so the loop closes.
- `make-short -- --generator glass-count --states ...`; the desktop New Short form offers it first
  (all 50 states, 60 s, drop order shuffled by the seed).
- Shorts may now be 15–60 s (decision below); QA and the desktop form use the new range.
- S0007 `glass-50`: all 50 states, 60 s, seed 1; breaks on marble 37 (Oklahoma) at 49.4 s.
  `output/final-v002.mp4`, QA 21/21 pass (`shorts/S0007-glass-50/qa/final-v002.qa.md`). v001 warned
  on the loop seam (the question's pulse); fixed in `a556d78`. Sound: -14.0 LUFS, limiter cut up to
  5.6 dB (S0004 was 5.6). Claude checked stills, not playback: the creator should watch and listen
  before approving.
- 3D test (creator: "separately, test whether we can do a realistic 3D version"): branch
  `spike/glass-3d`, not for merge; findings in `docs/SPIKE_3D_GLASS_2026-12-15.md` on that branch.
  Three.js in Remotion draws S0007's data with refractive glass, glossy flag marbles, shadows and 3D
  shards at 31.2 ms a frame (2D: 21.1 ms); 60 s renders in 70 s. Not realistic yet: the physics is
  flat (one plane of marbles) and the look needs art direction. Video in the throwaway Short
  `shorts/S9991-glass-3d-spike/output/final-v001.mp4` (delete when done).

## Desktop app (2026-12-14, branch `feat/desktop-app`)

The creator asked for a desktop app for the engine, built with Tauri. Built in `desktop/` (see
`desktop/README.md` and `docs/ARCHITECTURE.md` §16): Shorts library, New Short from the generator
contracts, review player (loop, frame stepping, timecode, safe-area overlay, stills), QA, render
history with retry, Publish (upload.json, approval in the creator's words, the uploader's check,
cover, Private upload after a second confirmation), Tasks with live logs and cancel, System with
the doctor. `npm run desktop` runs it; `npm run desktop:build` makes the NSIS installer.

Tested end to end in the running app on a throwaway Short (S9990, deleted afterwards): create,
preview, cancel a final mid-render, final, QA, approve (test only), upload.json and the uploader's
check. The Upload button was never pressed.

Found and fixed on the way: a cancelled render (Ctrl+C or the app) left its job record at
"rendering", because Remotion's own SIGINT listener exits the process at once (commit `e56f219`).

## Daily plan and S0006 (2026-12-14)

- Creator, on the descriptions: "why you have this in description generated from code ? delete that
  line and never say". Claude removed "Original physics simulation, animation and sound, generated
  from code." from S0005 (public) and S0006 (scheduled) in Studio (both "Changes saved"), and from
  the local drafts of S0002, S0003, S0005 and S0006. The uploader now refuses any title or
  description that says a video is made by code or AI (`machineMentions` in `src/domain/upload.ts`).

- Creator asked whether to upload daily; Claude recommended one Short a day, each one really
  different (YouTube's "inauthentic content" rule refuses to pay channels for near-identical videos), at a fixed US
  time, each approved by the creator, made in weekly batches. Creator: "lets create new video, better one with
  our flow which you said".
- Creator then pasted YouTube's recommendations: hook in the first 2 s with marbles moving and big
  readable flags; tight pacing with lead changes mid-race; an on-screen prompt or pinned comment
  asking which state viewers root for.
- Built (commits `d53d586`, `9164e19`): trapdoors (hinged flaps in the ramps that open on a timer; a
  marble on one drops to what lies below; hazard stripes, a warning blink, a thump, spark and glow
  on each drop; 5 of 9 course variants; course choice favours drops). Gate opens at 0.5 s (was 1.3);
  the question sits at the top over the first 2 s of racing with "COMMENT YOUR PICK"; marbles are
  bigger (radius 0.33, was 0.28).
- S0006 `south-8-doors`: TX, FL, GA, NC, TN, AL, LA, SC; 3 legs, 30 s, seed 4. 6 trapdoor drops (4
  in leg 1), 6 lead changes, a glass floor breaking every leg; Alabama leads the final, and North Carolina wins.
  Loop closure 0, -14.0 LUFS, limiter cut 3.0 dB. `final-v001.mp4` 1080x1920 rendered in 41.6 s,
  **QA pass, 21 of 21** (loop seam 0.43x a typical step). `upload.json` drafted (not made for kids,
  as the creator set for S0005).
- Creator: "upload it but schadule it for tommorow". Approved with `npm run approve`; uploaded by API in
  13.8 s as Private: video `dwA7MPR2zCE`. In Studio (connected Chrome), scheduled for Dec 15, 2026,
  9:00 PM GMT+4 = 12:00 PM New York, US lunch hour (Claude's pick; the creator named no time).
  Studio showed "Changes saved" and Visibility "Scheduled". A pinned comment has to wait until
  it is public.

## S0005 uploaded (2026-12-14)

- Creator, after watching `final-v003.mp4`: "lets upload". Recorded with `npm run approve`.
- Creator's answers: made for kids **yes** (their legal decision; YouTube turns comments off, so
  the "COMMENT YOUR STATE" ending gets no replies and the description no longer asks for comments);
  upload by **API, Private**; visibility **public right away** (the creator flips it in Studio:
  the uploader only uploads Private).
- `upload.json`: "8 States Marble Race: Which State Wins? 🏁", category 24 (Entertainment), 8 tags,
  no cover. Uploaded in 14.0 s as Private: video `F0Ve3Yt2EP8`; `npm run youtube -- stats` shows it
  on "Invisible Layer" as private. Studio: https://studio.youtube.com/video/F0Ve3Yt2EP8/edit
- Creator then said "change state and set set no for kids". Claude, in YouTube Studio in the
  connected Chrome: audience set to "No, it's not made for kids" (saved), visibility set to Public
  (saved). `npm run youtube -- stats` confirms public. `upload.json` now has `madeForKids: false`.
  The API project is unaudited, yet Studio did not lock the video: setting it public worked.
- Creator approved adding the comment ask back. In Studio the description line now reads "Which
  state were you cheering for? Comment your state for the next race!" (saved); `upload.json` matches.

## Creator feedback on S0004 (2026-12-14)

- Creator, after watching S0004 `final-v001.mp4`: "it dosnt have more interactions that will
  satisfy watchers, note that". Recorded as a requirement for every states race from now on.
- What the numbers show (from `layout.json` and `events.json`): racing is 20.0 s of the 36 s; the
  rest is the intro, results cards and the winner. Leg 1 had 1 peg and 2 spinners (2 peg hits),
  leg 2 only ramps (no pegs, no spinners), the final 6 bumps (10 hits). Marbles mostly roll alone
  down long ramps: few marble-to-marble contacts, and nothing on the course reacts except peg flashes.
- Plan to answer it (items 1-6 built on 2026-12-14, commit `49992e2`, except where marked later):
  1. Crowding: bottlenecks, narrow gaps and funnels in every leg, so marbles jostle, block and
     overtake each other.
  2. A course that reacts: pinball bumpers that kick, glass blocks that crack and shatter after hits,
     trapdoors and elimination pits (later), spinning wheels with pockets, boost pads and trampolines
     (later), elevators (later).
  3. Drama: live positions, lead-change callouts, a slow-motion photo finish when it is close
     (later), the last places marked "in danger".
  4. Feedback on every hit: sparks, impact rings, a stronger shake on big hits.
  5. More racing, less waiting: shorter cards between legs, so racing fills most of the Short.
  6. Viewers: "comment your state" prompt, a season table across the daily races (later), next
     races drawn from the comments (later).

## Interaction upgrade (2026-12-14, commit `49992e2`)

- Course parts: bumpers (kick sideways like pinball, KICK_SPEED 4.5), glass bars (crack on hits over
  0.9 world/s, shatter at 0 hp), glass floors across the course (hp = marbles + 1, or break 1.4 s
  after the first touch), windmills standing by the walls, necks (3r gaps), wall ledges above bumper
  fields. Eight course variants of four or five sections each.
- The course is 1.55 view bands tall; the camera follows the fight for the last place that advances
  and never lets the front slip out of view, so every crossing is filmed at the line. The course
  fades out under the band so the Shorts caption area stays calm.
- Live places per frame (smoothed over 9 frames), a crown on the leader with hysteresis, a "NEW
  LEADER" tag over each new leader (calls at least 1.2 s apart, none in the last 0.3 s), red rings
  on places that would be knocked out, markers for marbles above the view, sparks and impact rings,
  "COMMENT YOUR STATE" on the winner screen.
- Sound: `pop` (bumper) and `shatter` (glass) voices.
- Timing: intro 1.3 s, course swap 0.8 s, results 0.45 s; the final no longer reserves a knockout
  pause. Racing share of a 36 s Short, 8 states, 3 legs: 59% (S0004) to 71% (seed 4); trial seeds
  69-74%, winner's moment 3.1-4.7 s.
- S0005 `states-8-live`: same roster as S0004 (TX, CA, FL, NY, OH, AZ, GA, WA), 3 legs, 36 s,
  seed 4. California wins; 6 lead changes; glass breaks in every leg; racing 25.7 s (71%); -14.0
  LUFS, limiter cut 3.0 dB (5.6 dB in S0004). `final-v003.mp4`: **QA pass, 21 of 21**
  (`shorts/S0005-states-8-live/qa/final-v003.qa.md`). Not uploaded.
  - v001 warned motion-from-start (opening mean 0.0045 against a typical step of 1.42: the hook
    frame stood still). Fix: marbles hop at the gate, the question card pulses, bumpers breathe,
    all on the race clock so the seam stays smooth.
  - v002 warned loop-picture-seam (3.08 times a typical step). Cause: the first course came back
    for the loop with the glass that broke in leg 1 still missing. Fix: that course is drawn on its
    own pre-race timeline. v003 seam: 1.58 times a typical step (S0004: 2.15).
  - One render hung for 10 minutes on Remotion's `ffmpeg -hide_banner -devices` probe, before any
    frame; stopped and retried, the retry took 38 s.

## Research, the states race and YouTube connection (2026-12-13)

- Creator: S0003 got 5 views; research what engages a US audience and make bigger, better videos;
  long videos too. Findings: `docs/RESEARCH_2026-12-13.md` (commit `6a5d1ed`). Escape-ring videos
  are saturated; elimination marble races (2D, roster bar, "who wins?") and long simulation
  compilations get millions.
- Creator chose: **50 US States race** (Shorts, plus 8–12 min 16:9 long videos) and **a daily Short
  plus a weekly long video**.
- GitHub: remote `origin` = `https://github.com/LukaTypeScripter/test-video.git` (creator asked);
  `main` and `step-2-foundation` pushed. History checked for secrets first: none.
- `states-race` generator (commit `179c86f`): numpy marble physics; seeded courses of pegs, zigzag
  ramps, bumps and spinners; legs knock out the last marbles until one wins; the loop closes on the
  opening grid. Contracts `StatesRaceParams`, `StatesRaceLayout`, optional `layoutFile`. Scene:
  neon course, glossy marbles, roster, "Which state wins?" hook, results cards, winner screen. The
  portrait course stays clear of the Shorts buttons and caption, tested at the push-in zoom.
- Flags (commit `ac658c3`): creator asked for flags instead of state codes and approved
  downloading the 50 state flags from flagcdn.com (Flagpedia), 640 px PNGs, now in `public/flags`.
  Marbles wear their flag; the roster shows flag and code.
- S0004 `states-8`: TX, CA, FL, NY, OH, AZ, GA, WA; 3 legs; 36 s; seed 4. Washington wins.
  Rendered in 26.4 s; **QA pass, 21 of 21**. Sound -14.0 LUFS, limiter cut 5.6 dB after lowering
  the knockout bursts (was 8.6 dB). Not uploaded.
- YouTube API connected: creator signed in through the "Youtube Email" Chrome; channel
  "Invisible Layer" (0 subscribers, 1 video). Tokens in `.secrets/youtube/` (git-ignored). The
  creator wants Claude to schedule and upload; scheduling (`publishAt`) is not built yet, and each
  video still needs the creator's approval.

## YouTube manager (2026-12-08)

- Creator asked "can you upload videos? act as my youtube manager" and answered "yes" to: Claude
  uploads as Private after the creator approves each render; only the creator makes videos public.
  Recorded in the spec (§15.2, §26.4). Then asked for thumbnails, descriptions and titles too.
- Built: `npm run youtube -- auth | channel | cover | check | upload | link | stats [--record]` and
  `npm run approve`. Official YouTube Data and Analytics APIs, free, no new dependency: Google's
  loopback sign-in with PKCE, resumable uploads that pick up after a dropped connection, custom
  thumbnail, per-video numbers. Tokens in `.secrets/youtube/` (git-ignored).
- Gates, tested: no upload without a creator approval of that exact render, a QA report for it that
  did not fail, the same file size as at QA, `madeForKids` set by the creator, and no earlier upload.
  Uploads are always Private.
- TLS: this machine sets `NODE_TLS_REJECT_UNAUTHORIZED=0`; the YouTube tools switch certificate
  checks back on. Checked: before, a bad certificate connected; after, it was refused
  (`CERT_HAS_EXPIRED`) while Google's endpoints still connected.
- Limits to know: an unaudited API project's uploads stay Private (Google; an audit form exists);
  custom thumbnails need a phone-verified channel, and Shorts mostly show a frame picked in the app.
- S0003: `upload.json` written (title, description, tags, category 28, cover at frame 270 with
  "CAN IT ESCAPE?"); `output/cover.jpg` rendered (194 KB). `madeForKids` left unset for the creator.
- The creator was given S0003's title and description to upload by hand right away; the no-AI line
  was dropped from both drafts because Claude-written code generates the videos.

## Research and Escape Rings, S0003 (2026-12-08)

- Creator asked to research which satisfying videos get the most views and copy that style. Result
  (details and caveats in `docs/IMPLEMENTATION_PLAN.md` 3B): the "will the ball escape?" ring format
  is the best-documented hit in 2D satisfying sims; view figures are second-hand. Style copied, not
  any video: own physics, look and melody.
- Commits: `6b30205` generator, scene, contracts, tests; `89cfca6` engine 0.4.0.
- S0003 `escape-8`: 8 rings, 20 s, seed 11, A major pentatonic, glass, reverb 0.3. 60 bounces, 7 ring
  breaks, the last escape and chord at 16.69 s (counted from `events.json`).
- Sound, short-term level map: about -20 dB at the start, -15 to -16 dB around the breaks, loudest
  at the last escape and chord (-12.9 dB), the redraw run settling after. Mix -14.0 LUFS, true peak
  -1.5 dBTP, limiter cut up to 3.7 dB.
- Render, standard preset, 1080×1920: `final-v001.mp4` in 37.8 s (33.5 ms per frame), **QA pass,
  21 of 21** on the first render (`shorts/S0003-escape-8/qa/final-v001.qa.md`).
- Tuning measured on 4 seeds × 3 sizes: gravity 9 gave about 2 bounces a second and 2 of 4 seeds
  could not fit 8 rings in 20 s; gravity 28 with faster throws gives about 3.5 a second, and every
  tried seed fits in under 1 s of search.
- Publishing draft: `shorts/S0003-escape-8/publishing.md`. Not approved, not uploaded.

## Sorting Machine and S0002 (2026-12-08)

- Creator asked "create more satisfying video for youtube"; Step 3 started with the Sorting Machine.
  Mid-build the creator sent two references (2D physics sims, a ball counting to 1,000,000; titles only,
  read via oEmbed) and chose "finish sorting, then sims". The counter reference shaped S0002's swap
  counter.
- Commits: `00a0137` generator and scene (engine 0.3.0, contracts, fonts), `e213def` make-short
  `--generator` and `npm run still`.
- S0002 `sort-64`: 64 chips, bitonic, 20 s, seed 11, F major pentatonic, wood, reverb 0.25.
  21 stages, 672 comparisons, 322 swaps (counted from `events.json`; matches the on-screen counter).
- Sound, short-term level map (400 ms windows): early sort -18 to -22 dB, building to about -13 dB,
  loudest on the sweep and chord (-12.1 dB), relaxing through the scatter. Mix -14.0 LUFS, true peak
  -1.6 dBTP, limiter cut up to 4.7 dB (first mix: 2.8 dB, but the chord was no louder than the stages).
- Renders, standard preset, 1080×1920, 600 frames, concurrency 12: `final-v001.mp4` 45.8 s (51.5 ms per
  frame), QA pass with 1 warning (motion-from-start: opening mean 0.305 against 0.308 needed, because the
  loop opened on 0.3 s of rest); `final-v002.mp4` 33.5 s (33.8 ms per frame) after the first stage moved
  to frame 0, **QA pass, 21 of 21** (`shorts/S0002-sort-64/qa/final-v002.qa.md`).
- No Remotion audio-download retries in either render (the job-record fix `68270e4`; the machine is also
  much faster than on 2026-12-07, so this does not isolate the fix).
- Publishing draft (titles, description, keywords, pinned comment, cover frames):
  `shorts/S0002-sort-64/publishing.md`. Not approved, not uploaded.
- Fonts: `@fontsource/ibm-plex-mono` 5.3.2 and `@fontsource/space-grotesk` 5.3.1, OFL 1.1, installed
  with TLS certificate checks on (`NODE_TLS_REJECT_UNAUTHORIZED` unset for the command); 0 vulnerabilities.

## Done after the restart (2026-12-08)

- Render job-record fix verified and committed as `68270e4`: tsc clean, Vitest 24 passed (2 new
  job-record tests), contracts in sync (`.cache/ts-check.log`). Cause, measured: one write-and-rename of
  the job record took about 2.4 s on drive E (12 runs, median 2448 ms, max 2724 ms), and the render saved
  it synchronously on progress ticks, blocking the Node event loop that also serves the render's media;
  Remotion's audio download hit its 20 s no-data timeout twice. Fix: `JobRecord` writes in the background,
  one write at a time, newest state last, `flush()` before relying on the file; progress saved every 2 s.
  Not yet confirmed on a full render; the next render will show whether the audio download still retries.
- `scripts/make-short.ts` and `scripts/qa.ts` committed as `0a14ea9`.
- The stray `R20261208-054902-gp9v.json.133816.tmp` was already gone; nothing to delete.
- After the restart: 258 processes, 112 GB of 127 GB RAM free. Doctor fails only on free space on C,
  which swung between 14.5 and 23.5 GB within minutes (5.8 GB freed in 20 s) while no project job ran;
  the project writes nothing large to C, and the cause is outside it.

## Open work (uncommitted, 2026-12-08)

- `scripts/studio.ts` is type-checked but has never been run; commit it once it has been exercised.
- `shorts/*/short.json` and `shorts/*/qa/*.qa.{json,md}` are not ignored and not committed. Decide
  whether Short records and QA reports belong in git (they are small and serve as evidence).
- **Limiter finding:** in S0001's new mix the limiter acts only on the payoff hit (frame 480, where 12
  ring strikes, the chord and the thump land together): 7.2 dB there; 98.2 % of the loop is cut by less
  than 0.5 dB; the median tick is not cut. Possible change, if the hit sounds flattened: lower the 12
  coincident strikes at the sync so the chord carries the hit.

## "After" run results (2026-12-08, `.cache/after-run.log`)

- make-short: -14.0 LUFS, true peak -1.6 dBTP, limiter cut up to 7.2 dB (warning recorded).
- Render: completed in 3114.9 s (52 min; the baseline took 83 min), 540x960, 600 frames, concurrency 12.
- QA: 21 of 21 checks passed (`shorts/S0001-orbit-sync/qa/preview.qa.md`).
- FFmpeg EBU R128: `compare-before.mp4` -25.1 LUFS integrated, true peak -1.0 dBFS, LRA 1.6 LU;
  `compare-after.mp4` -14.0 LUFS, true peak -1.6 dBFS, LRA 1.5 LU.

## Machine state found on 2026-12-08 (before the restart)

- 1,015 processes were running: 230 bash, 148 tail, 142 conhost, 61 node, 43 grep, 22 hung taskkill.
  Most were leftover watchers and jobs from Claude Code sessions, including other projects' sessions
  (oddiex: a `bo:dev` dev server whose Node process held about 11 GB, Jest runs, many
  `watch-agents.sh` and `tail -F` watchers). Four Node processes held about 34 GB private memory.
- Nine of this project's orphaned log watchers were killed; nothing of other sessions was touched.
- Process listing through WMI (`Get-CimInstance`) and `Get-Process` with paths did not answer within
  5-11 min; `[System.Diagnostics.Process]::GetProcesses()` and Git Bash's `/proc` did.
- Git Bash process chains break (a parent shell exits after starting a child), so "parent is gone"
  does not mean a process is abandoned; a kill script built on that rule was stopped before it killed.

## Sound and payoff upgrade (2026-12-08, committed `04878f2`)

Approved by the creator ("yea") after the proposal in the conversation. In the working tree:
- Engine: BS.1770 loudness and true peak (`audio/loudness.py`), look-ahead limiter and mastering to
  -14 LUFS / -1.5 dBTP (`audio/master.py`), synthesized room (`audio/reverb.py`), modal struck voices in
  glass, wood and metal, a riser and a low thump (`audio/voices.py`), a key per Short
  (`audio/scale.py`), sample-accurate event times. Engine version 0.2.0.
- Orbit grid: the sync moves to 80 % of the loop, with a build (glow, louder strikes, riser, camera
  push), the hit (chord, flash, shockwave) and a release. New `scene.bin` track (zoom, flash, wave).
- Contracts: `AudioSettings` carries the loudness target, true-peak ceiling and `SoundDesign`;
  `AudioInfo` reports measured loudness, true peak and limiter depth; `GeneratorResult.scene`.
- `make-short` takes `--key --scale --material --reverb`; the default key comes from the seed.
- Not done, by judgment: events are not snapped to a beat grid. Each ring is already an exact even
  pulse and the rings form a polyrhythm that realigns once per loop; snapping would make the pulses
  uneven by up to 100 ms.
- Checks: tsc clean, Vitest 22 passed, contracts in sync (`.cache/ts-check.log`); ruff format and
  check clean, mypy clean, pytest 61 passed (`.cache/py-check.log`, 2026-12-08 02:49). The first pytest
  run had one failure, a test that expected the wrong value; it was corrected. Doctor fails only on
  drive C free space (17.9 GB, minimum 20).
- `make-short.ts` (with the new options), `qa.ts` and `studio.ts` are not committed yet; the "after" run
  exercised make-short and QA successfully.
- Baseline for comparison: `shorts/S0001-orbit-sync/previews/compare-before.mp4` (old engine, 540x960,
  600 frames; the render took 83 min on the degraded machine).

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
| 2026-12-14 | Desktop studio app with Tauri 2, Shorts workflow first; approvals and uploads only through the existing gated scripts | Creator |
| 2026-12-14 | Shorts may run 15–60 s (was 15–45 s), for number-guess Shorts such as the glass count | Creator |

## Open decisions

1. Git: remote `origin` on GitHub since 2026-12-13 (creator).
2. Step 3 order after the Sorting Machine: 2D physics simulations next (creator, 2026-12-08); Packet Flow and Chip Assembly after that, unless the creator swaps them.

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
- 2026-12-08: the S0001 preview (540x960, 600 frames) took 83 min, about 8.3 s per frame. The first
  attempt failed because 12 parallel reads of the 2.3 MB motion file exceeded Remotion's 28 s load
  timeout (fixed in 6b9ad65). Drive C fell from 19.6 to 17.9 GB free during the render; this project's
  temp, caches and outputs are on E, and the cause was not found. Later the system ran critically low
  on memory (127 GB installed): Claude Code stopped a pytest run and a file search, and a process
  listing did not answer within 5 minutes, so the memory user was not identified.
- Earlier stopped `uv sync` runs left orphaned `uv.exe` processes holding locks. They exited on their own;
  `Get-Process` filtered to this project's paths later found none.

## Known issues (found by QA, not yet fixed)

1. **Loudness is about 6 LU under target** (fix written in the sound upgrade above; not yet verified on a
   render). The smoke Short measured −20.2 LUFS integrated against the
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
| 2.x | Later commits: d94183d end-to-end render and QA, 89173e8 faster engine start, 0eae992 bench, 6b9ad65 file server fix, ad7d980 render command, 04878f2 sound and payoff upgrade, 68270e4 job-record fix, 0a14ea9 make-short and qa commands | `git log` |
| 2.x | Job-record fix: tsc clean, Vitest 24 passed, contracts in sync (2026-12-08, after the restart) | `.cache/ts-check.log` |
