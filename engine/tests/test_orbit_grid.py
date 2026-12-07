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


def test_is_deterministic() -> None:
    a, b = make(), make()
    np.testing.assert_array_equal(a.motion, b.motion)
    assert a.events == b.events


def test_loop_closes_exactly() -> None:
    assert make().loop_closure_error < 1e-9


def test_seam_is_an_ordinary_step() -> None:
    """Going from the last frame back to frame 0 moves no further than any other frame step."""
    pos = make().motion[..., :2].astype(np.float64)
    steps = np.linalg.norm(np.diff(pos, axis=0), axis=-1).max(axis=1)
    seam = np.linalg.norm(pos[0] - pos[-1], axis=-1).max()
    assert seam <= steps.max() * 1.001


def test_every_lead_starts_at_the_top() -> None:
    out = make(per_ring=6)
    leads = out.motion[0, ::6]
    np.testing.assert_allclose(leads[:, 0], 0.0, atol=1e-6)
    assert np.all(leads[:, 1] > 0)


def test_motion_starts_on_frame_zero() -> None:
    pos = make().motion[..., :2]
    assert np.abs(pos[1] - pos[0]).max() > 1e-3


def test_events_match_the_rings() -> None:
    out = make(rings=4)
    ticks = [e for e in out.events if e.kind == "tick"]
    chimes = [e for e in out.events if e.kind == "chime"]
    assert len(ticks) == 1 + 2 + 3 + 4
    assert [c.frame for c in chimes] == [0]
    assert all(0 <= e.frame < 90 for e in out.events)
    assert all(0.0 <= e.value <= 1.0 and -1.0 <= e.pan <= 1.0 for e in out.events)
    assert out.events == sorted(out.events, key=lambda e: (e.frame, e.kind, e.value))
