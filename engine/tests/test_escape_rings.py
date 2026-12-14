from __future__ import annotations

from functools import cache

import numpy as np
import pytest

from invisible_engine.generators import escape_rings as er
from invisible_engine.generators.base import GeneratorOutput, Timing

FPS = 30


def timing(seconds: float = 20.0, seed: int = 11) -> Timing:
    return Timing(fps=FPS, duration_frames=round(seconds * FPS), loop=True, seed=seed)


@cache
def make(rings: int = 8, seconds: float = 20.0, seed: int = 11) -> GeneratorOutput:
    return er.generate(rings, timing(seconds, seed))


@cache
def plan(rings: int = 8, seconds: float = 20.0, seed: int = 11) -> er.Plan:
    return er.plan(rings, timing(seconds, seed))


def test_shapes_and_channels() -> None:
    out = make()
    assert out.motion.shape == (600, 9, len(er.CHANNELS))
    assert out.scene.shape == (600, 1, len(er.SCENE_CHANNELS))
    assert out.motion.dtype == np.float32 and out.scene.dtype == np.float32
    assert out.channels == er.CHANNELS and out.scene_channels == er.SCENE_CHANNELS


def test_is_deterministic_and_the_seed_matters() -> None:
    a = er.generate(6, timing(seed=5))
    b = er.generate(6, timing(seed=5))
    c = er.generate(6, timing(seed=6))
    assert np.array_equal(a.motion, b.motion) and a.events == b.events
    assert not np.array_equal(a.motion, c.motion)


@pytest.mark.parametrize(
    ("rings", "seconds", "seed"), [(8, 20, 11), (3, 15, 1), (6, 20, 2), (10, 30, 3)]
)
def test_loop_closes(rings: int, seconds: float, seed: int) -> None:
    assert make(rings, seconds, seed).loop_closure_error < 1e-9


def test_the_recorded_run_retraces_the_chosen_candidate() -> None:
    rings, phases, start = er.choose(8, timing())
    latest = 20.0 - er.tail_seconds(8)
    searched, _ = er.simulate(rings, phases, start, latest, FPS)
    _, run = er.simulate(rings, phases, start, latest, FPS, record=True)
    assert run is not None
    assert run.escapes == [float(e) for e in searched[0]]


def test_every_ring_turns_a_whole_number_of_times_per_loop() -> None:
    p = plan()
    turns = p.rings.omega * 20.0 / (2.0 * np.pi)
    assert np.allclose(turns, np.round(turns)) and (np.abs(turns) >= 1).all()
    assert (
        np.sign(p.rings.omega[:-1]) != np.sign(p.rings.omega[1:])
    ).all()  # neighbours counter-rotate


def test_bounces_land_on_the_ring_and_never_in_its_gap() -> None:
    p = plan()
    for bounce in p.run.bounces:
        step = round(bounce.time / p.run.dt)
        x, y = p.run.x[step], p.run.y[step]
        radius = p.rings.radii[bounce.ring]
        assert np.hypot(x, y) + er.BALL_RADIUS == pytest.approx(radius, abs=0.05)
        gap_at = p.phases[bounce.ring] + p.rings.omega[bounce.ring] * bounce.time
        off = abs(float(er._wrap(np.array(np.arctan2(y, x) - gap_at))))
        assert off > er.GAP / 2.0 - np.arcsin(er.BALL_RADIUS / radius) - 0.05


def test_the_ball_breaks_out_ring_by_ring_inside_the_frame() -> None:
    p = plan()
    for i, when in enumerate(p.escapes):
        before = round(when / p.run.dt) - 1
        assert (
            np.hypot(p.run.x[: before + 1], p.run.y[: before + 1]).max() <= p.rings.radii[i] + 1e-9
        )
    last = round(p.escapes[-1] / p.run.dt)
    assert np.hypot(p.run.x[:last], p.run.y[:last]).max() <= er.OUTER_RADIUS + 1e-9


def test_escapes_fill_the_loop() -> None:
    p = plan()
    latest = 20.0 - er.tail_seconds(8)
    assert er.FIRST_ESCAPE_S[0] <= p.escapes[0] <= er.FIRST_ESCAPE_S[1]  # the hook comes early
    assert latest - er.LAST_ESCAPE_SLACK_S <= p.escapes[-1] <= latest
    assert min(np.diff([0.0, *p.escapes])) >= er.MIN_GAP_S
    assert p.redraw[-1] + er.DRAW_EACH_S <= p.appear


def test_every_bounce_plays_the_next_note_of_the_phrase() -> None:
    p = plan()
    last = p.escapes[-1]
    bounces = [b for b in p.run.bounces if b.time < last]
    phrase = er.motif(np.random.default_rng([11, 1]))
    ticks = [e for e in p.events if e.kind == "tick" and e.frame < last * FPS]
    on_bounce = {round(b.time * FPS, 6) for b in bounces}
    notes = [e for e in ticks if round(e.frame, 6) in on_bounce]
    assert len(notes) == len(bounces)
    for j, (bounce, note) in enumerate(zip(bounces, notes, strict=True)):
        expected = er._value(phrase[j % er.MOTIF] + er._shift(bounce.ring, 8))
        assert note.value == pytest.approx(expected)


def test_the_melody_climbs_and_swells_into_the_last_escape() -> None:
    p = plan()
    last = p.escapes[-1]
    notes = [e for e in p.events if e.kind == "tick" and e.frame < last * FPS]
    third = len(notes) // 3
    assert np.mean([e.value for e in notes[-third:]]) > np.mean([e.value for e in notes[:third]])
    assert np.mean([e.gain for e in notes[-third:]]) > np.mean([e.gain for e in notes[:third]])
    chimes = [e for e in p.events if e.kind == "chime"]
    assert len(chimes) == 1 and chimes[0].frame == pytest.approx(last * FPS)
    assert chimes[0].gain == max(e.gain for e in p.events)


def test_events_are_in_range_and_in_order() -> None:
    events = make().events
    frames = [e.frame for e in events]
    assert frames == sorted(frames)
    assert frames[0] >= 0.0 and frames[-1] < 600
    for e in events:
        assert 0.0 <= e.value <= 1.0 and 0.0 <= e.gain <= 1.0 and -1.0 <= e.pan <= 1.0


def test_the_counter_climbs_then_spins_back_to_zero() -> None:
    out = make()
    p = plan()
    names = er.SCENE_CHANNELS
    bounces = out.scene[:, 0, names.index("bounces")]
    escapes = out.scene[:, 0, names.index("escapes")]
    escaped = out.scene[:, 0, names.index("escaped")]
    gone = round((p.escapes[-1] + er.HOLD_S) * FPS)
    assert (np.diff(bounces[:gone]) >= 0).all()
    assert bounces[gone - 1] == sum(1 for b in p.run.bounces if b.time < p.escapes[-1])
    assert bounces[0] == 0 and bounces[-1] < 1.0
    assert escapes.max() == 8 and escapes[0] == 0 and escapes[-1] < 0.5
    assert escaped.max() == pytest.approx(1.0) and escaped[0] == 0.0


def test_the_ball_fades_out_and_returns_to_its_start() -> None:
    out = make()
    radius = out.motion[:, 0, er.CHANNELS.index("radius")]
    assert radius[0] == pytest.approx(er.BALL_RADIUS) and radius.min() == 0.0
    assert out.motion[-1, 0, 0] == pytest.approx(out.motion[0, 0, 0])
    assert out.motion[-1, 0, 1] == pytest.approx(out.motion[0, 0, 1])


def test_the_opening_is_already_moving() -> None:
    out = make()
    step = np.hypot(*(out.motion[1, 0, :2] - out.motion[0, 0, :2]))
    assert step > 0.15  # the ball is thrown on frame 0, not resting


def test_too_short_shorts_are_refused() -> None:
    with pytest.raises(ValueError, match="too short"):
        er.generate(10, timing(seconds=6.0))
