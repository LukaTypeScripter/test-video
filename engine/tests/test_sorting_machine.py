from __future__ import annotations

import itertools

import numpy as np
import pytest

from invisible_engine.generators import sorting_machine as sm
from invisible_engine.generators.base import GeneratorOutput, Timing

FPS = 30


def timing(seconds: float = 12.0, seed: int = 3) -> Timing:
    return Timing(fps=FPS, duration_frames=round(seconds * FPS), loop=True, seed=seed)


def make(count: int = 16, seconds: float = 12.0, seed: int = 3) -> GeneratorOutput:
    return sm.generate("bitonic", count, timing(seconds, seed))


def run_network(count: int, inputs: np.ndarray) -> np.ndarray:
    """Applies the network to many inputs at once: rows are inputs, columns are slots."""
    data = inputs.copy()
    for stage in sm.bitonic_stages(count):
        for upper, lower, ascending in stage:
            a, b = data[:, upper].copy(), data[:, lower].copy()
            low, high = np.minimum(a, b), np.maximum(a, b)
            data[:, upper], data[:, lower] = (low, high) if ascending else (high, low)
    return data


def test_network_sorts_every_input() -> None:
    # The 0-1 principle: a comparator network sorts every input if it sorts every 0-1 input.
    for count in (2, 4, 8, 16):
        bits = np.array(list(itertools.product((0, 1), repeat=count)), dtype=np.int64)
        assert np.all(np.diff(run_network(count, bits), axis=1) >= 0)
    perms = np.array(list(itertools.permutations(range(8))), dtype=np.int64)
    np.testing.assert_array_equal(run_network(8, perms), np.tile(np.arange(8), (len(perms), 1)))


def test_network_shape() -> None:
    stages = sm.bitonic_stages(64)
    assert len(stages) == 21  # log2(64) * (log2(64) + 1) / 2
    for stage in stages:
        slots = [s for upper, lower, _ in stage for s in (upper, lower)]
        assert sorted(slots) == list(range(64))  # every slot is compared exactly once per stage
    with pytest.raises(ValueError):
        sm.bitonic_stages(24)


def test_shape_dtype_and_channels() -> None:
    out = make()
    assert out.motion.shape == (360, 16, 6)
    assert out.motion.dtype == np.float32
    assert out.channels == ["x", "y", "z", "length", "pop", "glow"]
    assert out.scene.shape == (360, 1, 7)
    assert out.scene_channels == ["zoom", "yaw", "flash", "scanY", "scanAlpha", "counter", "solved"]
    assert np.all(np.isfinite(out.motion)) and np.all(np.isfinite(out.scene))


def test_is_deterministic_and_the_seed_sets_the_shuffle() -> None:
    a, b = make(), make()
    np.testing.assert_array_equal(a.motion, b.motion)
    np.testing.assert_array_equal(a.scene, b.scene)
    assert a.events == b.events
    other = make(seed=4)
    assert not np.array_equal(a.motion[0, :, 1], other.motion[0, :, 1])


def test_loop_closes_exactly() -> None:
    assert make().loop_closure_error < 1e-9
    assert make(count=64, seconds=20).loop_closure_error < 1e-9


def slots_at(out: GeneratorOutput, frame: int, count: int) -> np.ndarray:
    """Which slot each chip is in at a frame where every chip is at rest."""
    y = out.motion[frame, :, 1].astype(np.float64)
    slots = (count - 1) / 2 - y
    np.testing.assert_allclose(slots, np.round(slots), atol=1e-4)
    return np.round(slots).astype(np.int64)


def test_opens_shuffled_and_is_sorted_by_the_payoff() -> None:
    count, seconds = 32, 15.0
    out = make(count, seconds)
    tl = sm.timeline(count, seconds)
    opening = slots_at(out, 0, count)
    assert sorted(opening) == list(range(count))  # a permutation: one chip per slot
    assert not np.array_equal(opening, np.arange(count))
    sweep = int(np.ceil(tl.sweep_start * FPS))
    np.testing.assert_array_equal(slots_at(out, sweep, count), np.arange(count))
    np.testing.assert_array_equal(slots_at(out, out.motion.shape[0] - 1, count), opening)


def test_chips_keep_their_length_and_longer_chips_end_lower() -> None:
    out = make()
    lengths = out.motion[:, :, 3]
    assert np.all(lengths == lengths[0])
    assert np.all(np.diff(lengths[0]) > 0)


def test_every_swap_lands_with_a_note_and_the_sweep_climbs() -> None:
    count, seconds = 16, 12.0
    p = sm.plan(count, timing(seconds))
    out = make(count, seconds)
    tl = p.timeline
    ticks = [e for e in out.events if e.kind == "tick"]
    sweep = [e for e in ticks if e.frame >= tl.sweep_start * FPS - 1e-9]
    assert len(ticks) - len(sweep) == p.swaps > 0
    assert [e.value for e in sweep] == sorted(e.value for e in sweep)
    assert sweep[0].value == 0.0 and sweep[-1].value == 1.0
    chimes = [e for e in out.events if e.kind == "chime"]
    assert len(chimes) == 1 and chimes[0].frame == pytest.approx(tl.chord_at * FPS)


def test_events_are_in_range_and_in_order() -> None:
    out = make(count=64, seconds=20)
    frames = [e.frame for e in out.events]
    assert frames == sorted(frames)
    assert frames[0] >= 0 and frames[-1] < 20 * FPS
    for e in out.events:
        assert 0.0 <= e.value <= 1.0 and 0.0 <= e.gain <= 1.0 and -1.0 <= e.pan <= 1.0


def test_stages_speed_up_and_each_finishes_before_the_next() -> None:
    tl = sm.timeline(64, 20.0)
    lengths = np.array(tl.stage_lengths)
    assert np.all(np.diff(lengths) < 0)
    assert lengths[-1] / lengths[0] == pytest.approx(sm.ACCEL)
    longest_flight = sm.SPREAD * lengths + np.minimum(sm.TRAVEL * lengths, sm.TRAVEL_MAX_S)
    assert np.all(longest_flight < lengths)
    assert tl.scatter_start + sm.SCATTER_S + sm.REST_S == pytest.approx(20.0)


def test_seam_is_an_ordinary_step() -> None:
    """Going from the last frame back to frame 0 moves no further than a typical frame step."""
    out = make(count=32, seconds=15)
    data = out.motion.astype(np.float64)
    steps = np.abs(np.diff(data, axis=0)).max(axis=(1, 2))
    seam = np.abs(data[0] - data[-1]).max()
    assert seam <= np.median(steps) * 2.5
    scene = out.scene[:, 0, :].astype(np.float64)
    assert np.abs(scene[0] - scene[-1]).max() <= np.abs(np.diff(scene, axis=0)).max()


def test_too_short_a_short_is_refused() -> None:
    with pytest.raises(ValueError, match="need at least"):
        make(count=128, seconds=8)
    with pytest.raises(ValueError):
        sm.generate("quick", 16, timing())


def test_counter_climbs_with_each_swap_then_spins_back_to_zero() -> None:
    count, seconds = 32, 15.0
    p = sm.plan(count, timing(seconds))
    out = make(count, seconds)
    tl = p.timeline
    counter = out.scene[:, 0, 5].astype(np.float64)
    solved = out.scene[:, 0, 6].astype(np.float64)
    assert counter[0] == 0 and counter[-1] == 0
    sorting = slice(0, int(tl.sorted_at * FPS))
    assert np.all(np.diff(counter[sorting]) >= 0)  # only climbs while sorting
    sweep = int(np.ceil(tl.sweep_start * FPS))
    assert counter[sweep] == p.swaps
    assert solved[sweep] == 1 and solved[0] == 0 and solved[-1] == 0
    after = slice(int(np.ceil(tl.scatter_start * FPS)), None)
    assert np.all(np.diff(counter[after]) <= 0)  # only falls during the scatter


def test_the_chord_is_the_loudest_moment() -> None:
    out = make(count=64, seconds=20)
    chord = next(e for e in out.events if e.kind == "chime")
    strikes = [e.gain for e in out.events if e.kind == "tick"]
    assert chord.gain > max(strikes)
    early = [e.gain for e in out.events if e.kind == "tick" and e.frame < 5 * FPS]
    late = [e.gain for e in out.events if e.kind == "tick" and 13 * FPS < e.frame < 15 * FPS]
    assert max(early) < min(late)  # strikes swell into the payoff
