from __future__ import annotations

import numpy as np

from invisible_engine.generators import orbit_grid
from invisible_engine.generators.base import GeneratorOutput, Timing


def make(duration: int = 90, rings: int = 4, per_ring: int = 6) -> GeneratorOutput:
    return orbit_grid.generate(
        rings, per_ring, 2.2, Timing(fps=30, duration_frames=duration, loop=True, seed=1)
    )


def test_shape_dtype_and_channels() -> None:
    out = make()
    assert out.motion.shape == (90, 24, 5)
    assert out.motion.dtype == np.float32
    assert out.channels == ["x", "y", "z", "scale", "glow"]
    assert out.scene.shape == (90, 1, 3)
    assert out.scene_channels == ["zoom", "flash", "wave"]


def test_is_deterministic() -> None:
    a, b = make(), make()
    np.testing.assert_array_equal(a.motion, b.motion)
    np.testing.assert_array_equal(a.scene, b.scene)
    assert a.events == b.events


def test_loop_closes_exactly() -> None:
    assert make().loop_closure_error < 1e-9


def test_seam_is_an_ordinary_step() -> None:
    """Going from the last frame back to frame 0 moves no further than any other frame step."""
    out = make()
    pos = out.motion[..., :2].astype(np.float64)
    steps = np.linalg.norm(np.diff(pos, axis=0), axis=-1).max(axis=1)
    seam = np.linalg.norm(pos[0] - pos[-1], axis=-1).max()
    assert seam <= steps.max() * 1.001
    # The payoff happens away from the seam, so the picture does not jump there either.
    scene = out.scene[:, 0, :].astype(np.float64)
    assert np.abs(scene[0] - scene[-1]).max() < np.abs(np.diff(scene, axis=0)).max()


def test_every_lead_lines_up_at_the_top_on_the_sync_frame() -> None:
    out = make(per_ring=6)
    sync = orbit_grid.sync_frame(90)
    assert sync == 72  # 80 % of the way through, after the build-up
    leads = out.motion[sync, ::6]
    np.testing.assert_allclose(leads[:, 0], 0.0, atol=1e-6)
    assert np.all(leads[:, 1] > 0)
    assert np.abs(out.motion[0, ::6, 0]).max() > 0.1  # the video opens mid-drift


def test_motion_starts_on_frame_zero() -> None:
    pos = make().motion[..., :2]
    assert np.abs(pos[1] - pos[0]).max() > 1e-3


def test_events_match_the_rings() -> None:
    out = make(rings=4)
    ticks = [e for e in out.events if e.kind == "tick"]
    chimes = [e for e in out.events if e.kind == "chime"]
    assert len(ticks) == 1 + 2 + 3 + 4
    assert [c.frame for c in chimes] == [72.0]
    assert not [e for e in out.events if e.kind == "swell"]  # 3 s is too short for the riser
    assert all(0 <= e.frame < 90 for e in out.events)
    assert all(0.0 <= e.value <= 1.0 and -1.0 <= e.pan <= 1.0 for e in out.events)
    assert all(0.0 <= e.gain <= 1.0 for e in out.events)
    assert out.events == sorted(out.events, key=lambda e: (e.frame, e.kind, e.value))


def test_each_strike_sounds_as_its_lead_passes_the_top() -> None:
    rings, per_ring = 5, 4
    out = make(duration=300, rings=rings, per_ring=per_ring)
    for event in (e for e in out.events if e.kind == "tick"):
        ring = round(event.value * (rings - 1))
        state = orbit_grid._state(np.array([event.frame]), rings, per_ring, 2.2, 300, 30)
        lead = state[0, ring * per_ring]
        assert abs(lead[0]) < 1e-6 and lead[1] > 0


def test_long_loops_build_with_a_riser_that_resolves_on_the_sync() -> None:
    out = make(duration=300, rings=12)
    sync = orbit_grid.sync_frame(300)
    swells = [e for e in out.events if e.kind == "swell"]
    assert [s.frame for s in swells] == [float(sync)]
    ticks = [e for e in out.events if e.kind == "tick"]
    in_build = [e.gain for e in ticks if sync - 40 <= e.frame < sync]
    calm = [e.gain for e in ticks if sync + 40 <= e.frame]
    assert in_build and calm and min(in_build) > max(calm)  # strikes swell into the sync


def test_scene_pushes_in_flashes_and_releases_around_the_sync() -> None:
    out = make(duration=300)
    sync = orbit_grid.sync_frame(300)
    zoom, flash, wave = (out.scene[:, 0, i] for i in range(3))
    assert int(np.argmax(zoom)) == sync
    assert zoom[sync] == np.float32(1.0 + orbit_grid.ZOOM)
    assert zoom[sync - 20] < zoom[sync - 5] < zoom[sync]  # pushing in
    assert zoom[sync + 5] > zoom[sync + 20]  # easing back out
    assert flash[sync] == 1.0 and flash[sync - 1] == 0.0 and flash[sync + 10] < flash[sync]
    assert wave[sync] == 0.0 and 0 < wave[sync + 5] < wave[sync + 10] < 1
    assert zoom.min() == 1.0 and np.all(zoom <= 1.0 + orbit_grid.ZOOM)
