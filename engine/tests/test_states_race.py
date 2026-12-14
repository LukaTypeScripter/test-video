from __future__ import annotations

import itertools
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


def test_racing_fills_most_of_the_short() -> None:
    for codes, legs, seconds, seed in [(SIX, 3, 36, 11), (TEN, 4, 44, 2)]:
        p = plan(codes, legs, seconds, seed)
        assert sum(leg.run.end for leg in p.legs) / seconds > 0.6


def test_glass_floors_hold_the_pack_and_shatter_before_anyone_finishes() -> None:
    floors = 0
    for codes, legs, seconds, seed in [(SIX, 3, 36, 11), (TEN, 4, 44, 2)]:
        for leg in plan(codes, legs, seconds, seed).legs:
            first = min(float(leg.run.finish[j]) for j in leg.run.order)
            for g in leg.course.floors:
                floors += 1
                assert g in leg.run.breaks, "a glass floor never broke"
                assert leg.run.breaks[g] < first
                cracks = [h for h in leg.run.hits if h.kind == "glass" and h.index == g]
                assert cracks and min(h.time for h in cracks) < leg.run.breaks[g]
    assert floors > 0


def test_bumpers_throw_marbles_off() -> None:
    p = plan()
    speeds = []
    for leg in p.legs:
        for h in leg.run.hits:
            f = int(np.ceil(h.time * FPS))
            if h.kind == "bumper" and h.time < leg.run.end and f + 1 < len(leg.run.xs):
                dx = leg.run.xs[f + 1, h.ball] - leg.run.xs[f, h.ball]
                dy = leg.run.ys[f + 1, h.ball] - leg.run.ys[f, h.ball]
                speeds.append(float(np.hypot(dx, dy)) * FPS)
    assert len(speeds) > 10
    assert np.median(speeds) > 0.3 * sr.KICK_SPEED


def test_live_places_and_lead_calls() -> None:
    p = plan()
    calls = 0
    for leg in p.legs:
        n = len(leg.entrants)
        assert (np.sort(leg.places, axis=1) == np.arange(1, n + 1)).all()
        times = [t for t, _ in leg.leads]
        assert all(t >= sr.LEAD_FIRST_S for t in times)
        assert all(b - a >= sr.LEAD_GAP_S for a, b in itertools.pairwise(times))
        assert all(t < leg.run.end - 0.3 for t in times)
        for t, j in leg.leads:
            assert leg.places[round(t * FPS), j] == 1
        for j in leg.run.order:  # across the line, a marble keeps its place
            f = min(int(np.ceil(leg.run.finish[j] * FPS)), len(leg.places) - 1)
            assert leg.places[f, j] == leg.run.order.index(j) + 1
        calls += len(leg.leads)
    assert calls > 0


def test_the_camera_follows_the_front_down_the_course() -> None:
    p = plan()
    box = p.box
    assert box.finish > box.view_bottom  # the course is taller than the view
    for leg in p.legs:
        assert (leg.cams >= 0).all() and (leg.cams <= box.max_cam + 1e-9).all()
        assert leg.cams[0] < 0.05
        end = min(round(leg.run.end * FPS), len(leg.cams) - 1)
        # the deciding crossing is filmed at the line; then the camera eases back to the knockouts
        assert leg.cams[end - 1] == pytest.approx(box.max_cam, abs=0.3)
        for f in range(0, end, 3):
            racing = [j for j in range(len(leg.entrants)) if not leg.run.finish[j] <= f / FPS]
            front = max(leg.run.ys[f, j] for j in racing)
            assert front - leg.cams[f] < box.view_bottom + 1.0  # the front stays on screen


def test_sparks_and_event_lists_pair_up() -> None:
    p = plan()
    layout = make().layout
    assert isinstance(layout, StatesRaceLayout)
    for leg, laid in zip(p.legs, layout.legs, strict=True):
        assert len(laid.bumper_hit_frames) == len(laid.bumper_hit_bumpers)
        assert len(laid.glass_hit_frames) == len(laid.glass_hit_blocks)
        assert len(laid.glass_break_frames) == len(laid.glass)
        assert len(laid.leader_frames) == len(laid.leader_entrants) == len(leg.leads)
        assert set(laid.leader_entrants) <= set(laid.entrants)
        n = len(laid.spark_frames)
        assert len(laid.spark_x) == len(laid.spark_y) == len(laid.spark_power) == n
        assert all(0 < pw <= 1 for pw in laid.spark_power)
        per_frame = np.bincount(laid.spark_frames) if n else np.zeros(1)
        assert per_frame.max() <= 4
        assert all(laid.gate_frame <= f <= laid.end_frame + 1 for f in laid.spark_frames)
    assert layout.view_top < layout.view_bottom


def test_new_sounds_follow_the_course() -> None:
    p = plan()
    kinds = {e.kind for e in p.events}
    assert {"pop", "shatter"} <= kinds
    breaks = sum(len(leg.run.breaks) for leg in p.legs)
    assert sum(1 for e in p.events if e.kind == "shatter") == breaks


SOUTH = ("TX", "FL", "GA", "NC", "TN", "AL", "LA", "SC")


def test_trapdoors_open_on_the_clock_the_renderer_uses() -> None:
    # open while (clock + 0.5) mod 2 < 0.8, as doorSwing reads it in the scene
    door = (0.0, 0.0, 1.0, 0.0, 0.06, 2.0, 0.8, 0.5)
    assert not sr.door_open(door, 1.0)
    assert sr.door_open(door, 1.9)
    assert not sr.door_open(door, 2.35)
    assert sr.door_open(door, 3.9)
    assert sr.door_open(door, -0.1)


def _floor_with_a_door(period: float, opened: float, phase: float) -> sr.Course:
    """A flat floor in three parts, the middle one a trapdoor, with one marble resting on it."""
    box = sr.box_for(1080, 1920)
    y = box.top + 2.0
    c = sr.Course(finish=y + 3.0)
    c.caps += [(box.left, y, 3.0, y, sr.WALL_R), (4.2, y, box.right, y, sr.WALL_R)]
    c.doors.append((3.0, y, 4.2, y, sr.WALL_R, period, opened, phase))
    c.spawn = np.array([[3.6, y - sr.WALL_R - 0.3 - 0.001]])
    return c


def test_a_shut_trapdoor_holds_a_marble_and_an_open_one_drops_it() -> None:
    shut = sr.simulate(_floor_with_a_door(100.0, 0.01, 50.0), 0.3, 1, 1.5, FPS)
    assert shut.time_up
    assert not [h for h in shut.hits if h.kind == "door"]
    floor_y = sr.box_for(1080, 1920).top + 2.0
    assert floor_y - 0.4 < shut.end_pos[0, 1] < floor_y  # still resting on the shut door
    opened = sr.simulate(_floor_with_a_door(100.0, 99.0, 0.0), 0.3, 1, 1.5, FPS)
    assert not opened.time_up and opened.order == [0]
    drops = [h for h in opened.hits if h.kind == "door"]
    assert len(drops) == 1 and drops[0].index == 0


def test_trapdoor_courses_drop_marbles_and_report_them() -> None:
    p = plan(SOUTH, 3, 30.0, 4)
    layout = make(SOUTH, 3, 30.0, 4).layout
    assert isinstance(layout, StatesRaceLayout)
    assert all(leg.course.doors for leg in p.legs)
    assert not any(leg.run.time_up for leg in p.legs)
    drops = 0
    for leg, laid in zip(p.legs, layout.legs, strict=True):
        assert len(laid.doors) == len(leg.course.doors)
        assert len(laid.door_drop_frames) == len(laid.door_drop_doors)
        assert all(0 <= d < len(laid.doors) for d in laid.door_drop_doors)
        assert all(laid.gate_frame <= f <= laid.end_frame + 1 for f in laid.door_drop_frames)
        drops += len(laid.door_drop_frames)
    assert drops >= 3
    thumps = [e for e in p.events if e.kind == "pop" and e.value == pytest.approx(1 / 14)]
    assert 1 <= len(thumps) <= drops


def test_the_race_starts_at_once_under_the_question() -> None:
    p = plan(SOUTH, 3, 30.0, 4)
    out = make(SOUTH, 3, 30.0, 4)
    title = sr.SCENE_CHANNELS.index("title")
    assert p.legs[0].gate == pytest.approx(sr.INTRO_S) and sr.INTRO_S <= 0.6
    assert out.scene[round(1.5 * FPS), 0, title] == 1.0  # still up while the marbles race
    assert out.scene[round((sr.TITLE_S + 0.5) * FPS), 0, title] == 0.0
    assert sum(leg.run.end for leg in p.legs) / 30.0 > 0.6
