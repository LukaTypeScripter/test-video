from __future__ import annotations

import itertools
import math
from functools import cache

import numpy as np
import pytest

from invisible_engine.contracts import CarSurvivalLayout
from invisible_engine.generators import car_survival as cs
from invisible_engine.generators.base import GeneratorOutput, Timing

FPS = 30
PAIR = ("pickup", "minivan")


def timing(seconds: float = 40.0, seed: int = 2) -> Timing:
    return Timing(fps=FPS, duration_frames=round(seconds * FPS), loop=True, seed=seed)


def new_car(kind: str, k: int = 0) -> tuple[cs.Car, cs.World]:
    world = cs.world_for(1080, 1920, 4)
    cell = world.cells[k]
    length = world.car_length()
    shape = cs.SHAPES[kind]
    car = cs.build_car(shape, length, cell.middle - length / 2, world.floor(cell), shape.stiffness)
    return car, world


@cache
def two_cars() -> GeneratorOutput:
    return cs.generate(list(PAIR), timing(), 1080, 1920, "1.0")


@cache
def two_car_plan() -> cs.Plan:
    return cs.plan(list(PAIR), timing(), 1080, 1920)


@pytest.mark.parametrize("kind", sorted(cs.SHAPES))
def test_every_car_builds_into_one_closed_skin(kind: str) -> None:
    car, world = new_car(kind)
    n = len(car.pos)
    assert len(set(car.outline)) == len(car.outline), "the skin passes each point once"
    assert all(0 <= i < n for ring in [car.outline, *car.windows, car.belt, car.roof] for i in ring)
    assert car.springs.min() >= 0 and car.springs.max() < n
    assert (car.rest > 0).all()
    floor = world.floor(world.cells[0])
    assert car.pos[:, 1].max() <= floor + 1e-9, "nothing below the floor"
    assert all(cs.window_area(car.pos, w) > 0.01 for w in car.windows)
    assert cs.cabin_ratio(car, car.pos) == pytest.approx(1.0)


@pytest.mark.parametrize("kind", sorted(cs.SHAPES))
def test_a_car_holds_its_own_weight(kind: str) -> None:
    car, world = new_car(kind)
    cell = world.cells[0]
    nothing = cs.Drops((), (), (), 0.5, 3.0)
    run = cs.simulate_bay(car, cell, world.floor(cell), world.rail(cell) + 0.3, nothing, 4.0, FPS)
    assert run.ratio.min() > 0.97, "no ball has touched it, so its roof must stand"
    assert all(math.isnan(b) for b in run.window_break)


def test_the_same_bay_runs_the_same_twice() -> None:
    car, world = new_car("sedan")
    cell = world.cells[0]
    drops = cs.drops_for(np.random.default_rng(5), world, 6.0)
    runs = [
        cs.simulate_bay(car, cell, world.floor(cell), world.rail(cell) + 0.3, drops, 5.0, FPS)
        for _ in range(2)
    ]
    assert np.array_equal(runs[0].nodes, runs[1].nodes)
    assert np.array_equal(runs[0].balls, runs[1].balls)
    assert len(runs[0].impacts) > 0, "balls hit the car"


def test_drops_get_heavier_by_stage_and_never_overlap_in_time() -> None:
    world = cs.world_for(1080, 1920, 4)
    drops = cs.drops_for(np.random.default_rng(1), world, 50.0)
    assert drops.times[0] == pytest.approx(cs.FIRST_DROP_S)
    assert all(b > a for a, b in zip(drops.times, drops.times[1:], strict=False))
    assert list(drops.stages) == sorted(drops.stages)
    for t, r, stage in zip(drops.times, drops.radii, drops.stages, strict=True):
        assert stage == cs.stage_at(t)
        assert r == pytest.approx(world.base_r * cs.STAGES[stage][1])


def test_slow_motion_slows_only_around_knockouts() -> None:
    assert cs.speed_at(5.0, [20.0]) == 1.0
    assert cs.speed_at(20.0, [20.0]) == pytest.approx(cs.SLOW)
    assert cs.speed_at(30.0, [20.0, 30.0]) == pytest.approx(cs.SLOW)


def fake_run(crush_at: float, dt: float = 0.1, until: float = 50.0) -> cs.BayRun:
    """A run whose cabin falls steadily from 1 to 0.3 by `crush_at`, then stays."""
    t = np.arange(0.0, until + dt, dt)
    ratio = np.clip(1.0 - 0.7 * t / crush_at, 0.3, 1.0)
    empty = np.zeros((len(t), 1, 2), dtype=np.float32)
    return cs.BayRun(
        dt=dt,
        nodes=empty,
        balls=empty,
        radius=np.zeros((len(t), 1), dtype=np.float32),
        sink=np.zeros((len(t), 1), dtype=np.float32),
        roll=np.zeros((len(t), 1), dtype=np.float32),
        wheel=np.ones(len(t), dtype=np.float32),
        ratio=ratio,
        slot_of=[],
        impacts=[],
        window_break=[math.nan, math.nan],
        slots=1,
    )


def test_the_crush_line_spaces_the_knockouts_and_keeps_a_survivor() -> None:
    trials = [fake_run(30.0), fake_run(45.0), fake_run(60.0), fake_run(90.0)]
    choice = cs.choose_line(trials, latest=46.0)
    assert choice is not None
    assert choice.winner == 3, "the toughest car survives here"
    knocked = sorted(t for t in choice.outs if math.isfinite(t))
    assert len(knocked) == 3
    assert knocked[0] >= cs.FIRST_OUT_S
    assert knocked[-1] <= 46.0
    assert all(b - a >= cs.OUT_GAP_S for a, b in itertools.pairwise(knocked))


def test_no_line_fits_when_two_cars_crush_together() -> None:
    assert cs.choose_line([fake_run(30.0), fake_run(30.0), fake_run(90.0)], latest=46.0) is None


def test_bad_rosters_are_refused() -> None:
    with pytest.raises(ValueError, match="at most"):
        cs.plan(["pickup", "pickup"], timing(), 1080, 1920)
    with pytest.raises(ValueError, match="two to four"):
        cs.plan(["pickup"], timing(), 1080, 1920)
    with pytest.raises(ValueError, match="too short"):
        cs.plan(list(PAIR), timing(seconds=15.0), 1080, 1920)


def test_one_car_is_knocked_out_and_the_other_survives() -> None:
    p = two_car_plan()
    knocked = [k for k, t in enumerate(p.outs) if math.isfinite(t)]
    assert len(knocked) == 1 and p.winner not in knocked
    t_out = p.outs[knocked[0]]
    assert p.runs[knocked[0]].crossing(p.line) == pytest.approx(t_out)
    assert math.isinf(p.runs[p.winner].crossing(p.line)), "the survivor's roof holds to the end"
    assert p.video(t_out) + cs.REVEAL_DELAY_S <= p.reveal + 1e-9 or p.reveal == pytest.approx(
        p.rebuild - cs.REVEAL_HOLD_S
    )
    assert p.rebuild - p.reveal == pytest.approx(cs.REVEAL_HOLD_S), "no dead air after the card"
    assert p.duration - p.rebuild >= cs.REBUILD_S - 1e-9


def test_the_loop_closes_on_new_cars() -> None:
    out = two_cars()
    assert out.loop_closure_error < 1e-6
    p = two_car_plan()
    assert p.sim(p.duration) == pytest.approx(0.0)
    assert p.sim(0.0) == pytest.approx(0.0)


def test_layout_matches_the_motion_and_the_run() -> None:
    out = two_cars()
    p = two_car_plan()
    layout = out.layout
    assert isinstance(layout, CarSurvivalLayout)
    total = sum(b.node_count + b.slot_count for b in layout.bays)
    assert out.motion.shape == (timing().duration_frames, total, len(cs.CHANNELS))
    assert out.scene.shape == (timing().duration_frames, len(PAIR), len(cs.SCENE_CHANNELS))
    assert layout.order[-1] == layout.winner
    loser = layout.order[0]
    bay = layout.bays[loser]
    assert bay.out_frame >= 0 and layout.bays[layout.winner].out_frame == -1
    out_col = cs.SCENE_CHANNELS.index("out")
    assert out.scene[bay.out_frame, loser, out_col] == 1.0
    assert out.scene[bay.out_frame - 1, loser, out_col] == 0.0
    count = cs.SCENE_CHANNELS.index("count")
    assert out.scene[:, 0, count].max() == layout.bays[layout.winner].out_count
    assert bay.out_count == p.dropped(p.outs[loser], p.outs[loser])
    for b in layout.bays:
        assert max(b.outline) < b.node_start + b.node_count
        assert b.slot_start == b.node_start + b.node_count


def test_sound_follows_the_story() -> None:
    out = two_cars()
    layout = out.layout
    assert isinstance(layout, CarSurvivalLayout)
    frames = [e.frame for e in out.events]
    assert frames == sorted(frames)
    kinds = {e.kind for e in out.events}
    assert {"pop", "click", "shatter", "chime", "tick"} <= kinds
    knock = layout.bays[layout.order[0]].out_frame
    assert any(e.kind == "shatter" and abs(e.frame - knock) <= 1 for e in out.events)
    assert any(e.kind == "chime" and abs(e.frame - layout.reveal_frame) <= 1 for e in out.events)
