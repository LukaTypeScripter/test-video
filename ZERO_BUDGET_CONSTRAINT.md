# ZERO-BUDGET IMPLEMENTATION CONSTRAINT

> Saved verbatim from the creator's instruction of 2026-12-07. Where this document and
> `INVISIBLE_LAYER_SPEC.md` disagree, this document wins on budget and on build order.

## Financial constraint

The project has a strict additional budget of $0.

The only existing paid service is my Claude Code subscription.

Do not require:
- Anthropic API credits.
- OpenAI API credits.
- ElevenLabs.
- Paid image generation.
- Paid video generation.
- Paid stock footage.
- Paid music libraries.
- Paid cloud rendering.
- Paid databases or hosting.
- Any additional subscription.

Do not recommend enabling pay-as-you-go API billing.

## Approved approach

Use local and free tools wherever possible:

- Claude Code subscription for development assistance.
- Remotion under the applicable individual Free License.
- React, TypeScript and Three.js.
- React Three Fiber and Drei.
- Blender.
- FFmpeg.
- Audacity.
- Kdenlive.
- OBS Studio.
- YouTube Audio Library.
- Free and properly licensed media assets.

Verify licenses before using tools or media in monetized videos.

## Production strategy

Prioritize original visuals that can be generated locally:

1. 3D environments.
2. Technical visualizations.
3. Motion graphics.
4. Animated diagrams.
5. Data visualizations.
6. Kinetic typography.
7. Screen recordings.
8. Properly licensed external footage.

Narration must support manually recorded audio as the primary workflow.

Do not require a paid synthetic voice provider.

## Development strategy

Do not build the entire Video Studio immediately.

Implement in this order:

1. Audit the environment and available hardware.
2. Build the Remotion rendering foundation.
3. Build three production-quality reusable visual scenes.
4. Render a 60-second cinematic prototype.
5. Produce the first complete documentary.
6. Produce Shorts.
7. Produce a second documentary.
8. Only then build additional studio management functionality based on actual workflow needs.

## Claude Code usage efficiency

- Work sequentially.
- Avoid parallel agent teams.
- Avoid unnecessary worktrees.
- Do not repeatedly analyze the entire repository.
- Maintain PROJECT_STATE.md.
- Maintain an implementation checklist.
- Use focused tasks.
- Run tests and rendering locally.
- Never regenerate working code without a concrete reason.

## Final acceptance criteria

The project must produce actual playable MP4 files without paid external APIs.

It must support:
- Long-form 16:9 video.
- Vertical 9:16 Shorts.
- Local rendering.
- Local audio editing and integration.
- Reusable original scenes.
- Organized episode assets.
- Quality checks.
- Human review and approval.

If a feature requires money, it must be optional and must never block the core production workflow.
