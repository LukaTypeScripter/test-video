from __future__ import annotations

from functools import cache

import numpy as np
import pytest

from invisible_engine.contracts import GlassCountLayout
from invisible_engine.generators import glass_count as gc
from invisible_engine.generators.base import GeneratorOutput, Timing

FPS = 30
STATES = [
    "TX",
    "CA",
    "FL",
    "NY",
    "OH",
    "AZ",
    "GA",
    "WA",
    "IL",
    "PA",
    "NC",
    "MI",
    "NJ",
    "VA",
    "MA",
    "TN",
    "IN",
    "MO",
    "MD",
    "WI",
    "CO",
    "MN",
    "SC",
    "AL",
    "LA",
    "KY",
    "OR",
    "OK",
    "CT",
    "UT",
    "IA",
    "NV",
    "AR",
    "MS",
    "KS",
    "NM",
    "NE",
    "ID",
    "WV",
    "HI",
]
THIRTY = tuple(STATES[:30])


def timing(seconds: float = 30.0, seed: int = 3) -> Timing:
    return Timing(fps=FPS, duration_frames=round(seconds * FPS), loop=True, seed=seed)


@cache
def plan(codes: tuple[str, ...] = THIRTY, seconds: float = 30.0, seed: int = 3) -> gc.Plan:
    return gc.plan(list(codes), timing(seconds, seed), 1080, 1920)


@cache
def make(codes: tuple[str, ...] = THIRTY, seconds: float = 30.0, seed: int = 3) -> GeneratorOutput:
    return gc.generate(list(codes), timing(seconds, seed), 1080, 1920, "1.0")


def layout(out: GeneratorOutput) -> GlassCountLayout:
    assert isinstance(out.layout, GlassCountLayout)
    return out.layout


def scene(out: GeneratorOutput, name: str) -> np.ndarray:
    return out.scene[:, 0, gc.SCENE_CHANNELS.index(name)]


def motion(out: GeneratorOutput, name: str) -> np.ndarray:
    return out.motion[:, :, gc.CHANNELS.index(name)]


def test_shapes_channels_and_layout() -> None:
    out = make()
    frames = 30 * FPS
    assert out.motion.shape == (frames, len(THIRTY), len(gc.CHANNELS))
    assert out.scene.shape == (frames, 1, len(gc.SCENE_CHANNELS))
    lay = layout(out)
    assert GlassCountLayout.model_validate(lay.model_dump(by_alias=True)) == lay
    assert [e.code for e in lay.entrants] == list(THIRTY)
    assert len(lay.drop_frames) == len(lay.land_frames) == len(THIRTY)
    assert len(lay.impact_frames) == len(lay.impact_x) == len(lay.impact_power)


def test_loop_closes() -> None:
    assert make().loop_closure_error < 1e-6
    assert gc.closure(plan()) < 1e-6


def test_is_deterministic_and_the_seed_matters() -> None:
    a = gc.generate(list(THIRTY), timing(), 1080, 1920, "1.0")
    assert np.array_equal(a.motion, make().motion)
    assert layout(a) == layout(make())
    others = {(layout(make(seed=s)).break_count, layout(make(seed=s)).break_frame) for s in (4, 5)}
    assert (layout(make()).break_count, layout(make()).break_frame) not in others


def test_the_glass_breaks_on_the_counted_landing() -> None:
    p = plan()
    lay = layout(make())
    landed = sorted(f for f in lay.land_frames if f >= 0)
    assert lay.break_count == len(landed) == len(p.run.landings) == p.count
    assert lay.break_frame == landed[-1] == lay.land_frames[lay.breaker]
    assert p.run.landings[p.count - 1].ball == lay.breaker
    # the strength was set between the damage before and after that landing
    chosen = p.run.landings[p.count - 1]
    assert chosen.before < p.strength < chosen.before + chosen.damage


def test_it_breaks_late_and_leaves_time_for_the_answer() -> None:
    lay = layout(make())
    frames = 30 * FPS
    end = frames - gc.AFTER_BREAK_S * FPS
    assert end - gc.BREAK_SPREAD_S * FPS - 2 <= lay.break_frame <= end + 2
    assert lay.slow_from < lay.break_frame < lay.slow_to
    assert lay.break_frame < lay.reveal_frame
    assert lay.mend_frame - lay.reveal_frame >= gc.REVEAL_HOLD_S * FPS - 1


def test_strength_falls_until_the_break_and_mends_for_the_loop() -> None:
    out = make()
    lay = layout(out)
    strength = scene(out, "strength")
    before = strength[: lay.break_frame]
    assert before[0] == 1.0
    assert np.all(np.diff(before) <= 1e-6)
    assert 0.0 < before[-1] < 0.25
    assert np.all(strength[lay.break_frame : lay.mend_frame] == 0.0)
    assert strength[-1] == pytest.approx(1.0, abs=1e-3)
    pane = scene(out, "pane")
    assert np.all(pane[: lay.break_frame] == 1.0)
    assert np.all(pane[lay.break_frame : lay.mend_frame] == 0.0)


def test_the_counter_climbs_one_at_a_time_and_returns_to_zero() -> None:
    out = make()
    lay = layout(out)
    count = scene(out, "count")
    assert count[0] == 0 and count[-1] == 0
    steps = np.diff(count[: lay.break_frame + 1])
    assert set(np.unique(steps)) <= {0.0, 1.0, 2.0}
    assert count[lay.break_frame] == lay.break_count
    assert np.all(count[lay.break_frame : lay.mend_frame] == lay.break_count)


def test_the_hook_opens_on_the_question_and_a_falling_marble() -> None:
    out = make()
    assert scene(out, "title")[0] == 1.0
    assert scene(out, "reveal")[0] == 0.0
    shown = (motion(out, "scale") > 0.5).any(axis=1)
    assert shown[: round(0.5 * FPS)].any()


def test_marbles_stay_in_the_jar_while_the_glass_holds() -> None:
    p = plan()
    out = make()
    lay = layout(out)
    x, y, state = motion(out, "x"), motion(out, "y"), motion(out, "state")
    held = state[: lay.break_frame] > 0
    left = p.jar.left + gc.WALL_R + 0.8 * p.r
    right = p.jar.right - gc.WALL_R - 0.8 * p.r
    floor = p.jar.pane_y - gc.PANE_R - 0.8 * p.r
    assert np.all(x[: lay.break_frame][held] >= left)
    assert np.all(x[: lay.break_frame][held] <= right)
    assert np.all(y[: lay.break_frame][held] <= floor)


def test_the_pile_pours_out_before_the_answer() -> None:
    out = make()
    lay = layout(out)
    scale = motion(out, "scale")
    still = (scale[lay.reveal_frame :] > 0).sum(axis=1)
    assert still[0] <= 0.15 * lay.break_count + 1
    assert np.all(scale[lay.mend_frame :] == 0.0)
    assert motion(out, "state")[lay.break_frame, lay.breaker] == gc.BREAKER


def test_marbles_never_dropped_stay_hidden() -> None:
    out = make()
    lay = layout(out)
    never = [e for e, f in enumerate(lay.drop_frames) if f < 0]
    assert never, "more marbles than the glass takes"
    assert np.all(motion(out, "scale")[:, never] == 0.0)
    assert all(lay.land_frames[e] < 0 for e in never)


def test_the_break_and_answer_are_heard() -> None:
    out = make()
    lay = layout(out)

    def heard(kind: str, frame: int) -> bool:
        return any(e.kind == kind and frame - 1 < e.frame <= frame for e in out.events)

    assert heard("shatter", lay.break_frame)
    assert heard("swell", lay.break_frame)
    assert heard("chime", lay.reveal_frame)
    ticks = [e for e in out.events if e.kind == "tick" and e.frame < lay.break_frame]
    assert len(ticks) >= lay.break_count - 1


def test_bad_rosters_and_durations_are_refused() -> None:
    with pytest.raises(ValueError, match="at most once"):
        gc.plan([*THIRTY[:-1], THIRTY[0]], timing(), 1080, 1920)
    with pytest.raises(ValueError, match="too short"):
        gc.plan(list(THIRTY), timing(4.0), 1080, 1920)
