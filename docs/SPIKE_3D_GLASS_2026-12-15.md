# Spike: a realistic 3D glass count (2026-12-15, branch `spike/glass-3d`)

**Question (creator, 2026-12-14):** can the glass count be made as a realistic 3D video, like the
3D physics Shorts that reach millions of views (`docs/RESEARCH_2026-12-14.md`)?

**Answer:** the rendering can, at a usable speed, inside the current pipeline (Three.js in Remotion,
no new dependencies, $0). It does not look realistic yet, for two reasons: the physics is still flat
(the marbles all sit in one plane), and the scene needs art direction. Both can be fixed without new
tools.

## What was built

`src/spikes/GlassCount3DScene.tsx` draws S0007's own motion data in 3D, in place of the 2D scene
(`src/generators/registry.ts` on this branch only). The question, counter, glass bar and answer card
are the 2D scene's HTML overlays, unchanged. The rendered video is in the throwaway Short
`shorts/S9991-glass-3d-spike/output/final-v001.mp4`.

- Glass: `MeshPhysicalMaterial` with transmission (refraction through the sides and the floor),
  tinted attenuation that turns from cyan to red as the glass weakens, clearcoat, and lit edges.
- Marbles: glossy spheres with clearcoat, each wearing its state flag across the front half, rolling
  with the physics.
- Light: a reflective room environment (`RoomEnvironment`), a key light with shadows, a cyan fill
  and a rim light; ACES tone mapping.
- Cracks: drawn into a texture on the pane, from the same impact list the 2D scene uses.
- Break: 44 extruded glass shards that tumble in 3D and cast shadows; the pile pours through.
- The dropper: a metal rail and a carriage that follows the spout.

## Measurements (1080×1920, 30 fps, 1800 frames, concurrency 12, ANGLE)

| Render | Total | Per frame, as the renderer reports it (render and encode) |
|---|---|---|
| 2D S0007 final-v002 | 48.1 s | 21.1 ms |
| 3D spike final-v001 | 69.8 s | 31.2 ms |

One full-size still, bundling included, took about 7 s. Three r187 dropped `PCFSoftShadowMap`
(it falls back to `PCFShadowMap`), so soft shadows need a different approach if wanted.

## What keeps it from looking realistic

1. **Flat physics.** The simulation is 2D: every marble lies in the same plane, so the pile reads as
   a wall of discs seen from the front. A real 3D jar needs the solver to run spheres in 3D, in a jar
   two or three marbles deep. The solver is numpy, all pairs; 50 spheres in 3D stays cheap. The
   damage model (direct hits, hits through the pile, load) carries over unchanged.
2. **A scripted shatter.** The shards fly on a formula from where the last hit landed. A realistic
   break would split the pane into pieces around the impact (a Voronoi fracture, computed in Python
   and shipped in the layout) and let the pile push them down.
3. **Art direction.** The backdrop still reads grey-blue under the key light, and the glass needs a
   brighter environment to show its refraction. This is lighting and colour work, not new tools.
4. **No bloom, depth of field or motion blur.** These would need a post-processing package
   (`@react-three/postprocessing`, free) or Remotion's own frame blending for motion blur.
5. **Flags stretch at the sphere's edges.** A better UV layout (or decals) fixes it.

## Recommendation

Publish the 2D S0007 first to test the format: it is finished, passes QA, and the format is what the
research says drives views. If it beats the states races, build the 3D renderer for the same
generator, starting with point 1 (3D sphere physics in a deep jar), then 3 and 2. The contract,
timeline, sound and overlays stay as they are.
