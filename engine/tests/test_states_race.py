from __future__ import annotations

from functools import cache

import numpy as np
import pytest

from invisible_engine.contracts import StatesRaceLayout
from invisible_engine.generators import states_race as sr
from invisible_engine.generators.base import GeneratorOutput, Timing

FPS = 30
SIX = ("TX", "CA", "FL", "NY", "OH", "AZ")
TEN = ("TX", "CA", "FL", "NY", "OH", "AZ", "GA", "WA", "IL", "PA")


def timing(seconds: float = 36.0, seed: int = 11) -> Timing:
    return Timing(fps=FPS, duration_frames=round(seconds * FPS), loop=True, seed=seed)


@cache
def plan(
    codes: tuple[str, ...] = SIX, legs: int = 3, seconds: float = 36.0, seed: int = 11
) -> sr.Plan:
    return sr.plan(list(codes), legs, timing(seconds, seed), 1080, 1920)


@cache
def make(
    codes: tuple[str, ...] = SIX, legs: int = 3, seconds: float = 36.0, seed: int = 11
) -> GeneratorOutput:
    return sr.generate(list(codes), legs, timing(seconds, seed), 1080, 1920, "1.0")


@pytest.mark.parametrize(
    ("count", "legs", "expected"),
    [
        (6, 3, [3, 2, 1]),
        (8, 3, [4, 2, 1]),
        (2, 1, [1]),
        (50, 10, [34, 23, 15, 10, 7, 5, 4, 3, 2, 1]),
    ],
)
def test_each_leg_knocks_someone_out_and_the_last_leaves_one(
    count: int, legs: int, expected: list[int]
) -> None:
    assert sr.advancing(count, legs) == expected


def test_too_many_legs_for_the_states_is_refused() -> None:
    with pytest.raises(ValueError, match="at least 4 states"):
        sr.advancing(3, 3)


def test_shapes_channels_and_layout() -> None:
    out = make()
    assert out.motion.shape == (36 * FPS, 6, len(sr.CHANNELS))
    assert out.scene.shape == (36 * FPS, 1, len(sr.SCENE_CHANNELS))
    assert out.motion.dtype == np.float32 and out.scene.dtype == np.float32
    assert isinstance(out.layout, StatesRaceLayout)
    StatesRaceLayout.model_validate_json(out.layout.model_dump_json(by_alias=True))
    assert [e.code for e in out.layout.entrants] == list(SIX)


@pytest.mark.parametrize(
    ("codes", "legs", "seconds", "seed"), [(SIX, 3, 36, 11), (TEN, 4, 44, 2), (SIX[:2], 1, 20, 5)]
)
def test_loop_closes(codes: tuple[str, ...], legs: int, seconds: float, seed: int) -> None:
    assert sr.closure(plan(codes, legs, seconds, seed)) < 1e-9


def test_is_deterministic_and_the_seed_matters() -> None:
    a = sr.plan(list(SIX), 3, timing(seed=5), 1080, 1920)
    b = sr.plan(list(SIX), 3, timing(seed=5), 1080, 1920)
    c = sr.plan(list(SIX), 3, timing(seed=6), 1080, 1920)
    assert a.events == b.events and a.standings == b.standings
    assert np.array_equal(a.legs[0].run.xs, b.legs[0].run.xs)
    assert not np.array_equal(a.legs[0].run.xs, c.legs[0].run.xs)


def test_legs_chain_survivors_and_rank_everyone() -> None:
    p = plan(TEN, 4, 44, 2)
    entrants = list(range(len(TEN)))
    for leg in p.legs:
        assert sorted(leg.entrants) == sorted(entrants)
        assert len(leg.run.order) == leg.advance
        assert sorted(leg.run.order + leg.run.eliminated) == list(range(len(leg.entrants)))
        assert leg.start <= leg.gate < leg.end <= leg.next
        entrants = [leg.entrants[j] for j in leg.run.order]
    assert entrants == [p.winner]
    assert p.standings[0] == p.winner and sorted(p.standings) == list(range(len(TEN)))
    assert p.legs[-1].end == p.win_start < p.reset_start < p.duration


def test_races_fill_their_time_without_running_out() -> None:
    for codes, legs, seconds, seed in [(SIX, 3, 36, 11), (TEN, 4, 44, 2)]:
        p = plan(codes, legs, seconds, seed)
        assert not any(leg.run.time_up for leg in p.legs)
        for leg in p.legs:
            assert leg.run.end > 3.0


def test_marbles_cross_the_line_in_the_recorded_order() -> None:
    for leg in plan().legs:
        times = [leg.run.finish[j] for j in leg.run.order]
        assert times == sorted(times)
        assert all(leg.run.finish_pos[j, 1] > leg.course.finish for j in leg.run.order)


def test_pegs_leave_room_for_a_marble_beside_the_walls() -> None:
    p = plan(TEN, 4, 44, 2)
    for leg in p.legs:
        for x, _, radius in leg.course.pegs:
            room = min(x - p.box.left, p.box.right - x) - radius - sr.WALL_R
            assert room > 2.0 * p.r


def test_the_grid_rests_on_the_gate_without_overlaps() -> None:
    p = plan(TEN, 4, 44, 2)
    for leg in p.legs:
        spawn = leg.course.spawn
        d = np.hypot(*(spawn[:, None, :] - spawn[None, :, :]).transpose(2, 0, 1))
        assert d[np.triu_indices(len(spawn), 1)].min() >= 2.0 * p.r
        assert (spawn[:, 1] < leg.course.gate_y).all()


def test_who_is_shown_when() -> None:
    p = plan()
    out = make()
    ch = {name: i for i, name in enumerate(sr.CHANNELS)}
    for k, leg in enumerate(p.legs):
        f = round(leg.gate * FPS) - 1  # just before the gate opens
        scale = out.motion[f, :, ch["scale"]]
        racing = set(leg.entrants)
        assert all(scale[e] > 0.99 for e in racing), (k, scale)
        assert all(scale[e] == 0.0 for e in range(len(SIX)) if e not in racing)
    on_stage = round((p.win_start + sr.WIN_FALL_S + 1.0) * FPS)
    assert out.motion[on_stage, p.winner, ch["scale"]] == pytest.approx(sr.WIN_SCALE, abs=0.01)


def test_the_hook_opens_on_the_question_and_the_payoff_lands_the_chord() -> None:
    p = plan()
    out = make()
    title = sr.SCENE_CHANNELS.index("title")
    assert out.scene[0, 0, title] == 1.0
    chimes = [e for e in p.events if e.kind == "chime"]
    assert len(chimes) == 1 and chimes[0].frame == pytest.approx(p.win_start * FPS)
    assert all(0 <= e.frame < 36 * FPS for e in p.events)


def test_state_colours_are_fixed_per_state() -> None:
    assert sr.state_colors("TX") == sr.state_colors("TX")
    colours = {sr.state_colors(code)[0] for code in sr.CODES}
    assert len(colours) == 50
    assert all(c.startswith("#") and len(c) == 7 for c in colours)


def test_bad_rosters_and_durations_are_refused() -> None:
    with pytest.raises(ValueError, match="only once"):
        sr.plan(["TX", "TX", "CA"], 1, timing(), 1080, 1920)
    with pytest.raises(ValueError, match="unknown state"):
        sr.plan(["TX", "XX"], 1, timing(), 1080, 1920)
    with pytest.raises(ValueError, match="too short"):
        sr.plan(list(SIX), 3, timing(seconds=15), 1080, 1920)
