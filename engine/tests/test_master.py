from __future__ import annotations

import math

import numpy as np
import pytest

from invisible_engine.audio import loudness, master

RATE = 48000


def strikes(seconds: float = 4.0, seed: int = 3) -> np.ndarray:
    """Sparse decaying tones: the hard case, with peaks far above the average level."""
    rng = np.random.default_rng(seed)
    n = int(seconds * RATE)
    out = np.zeros((2, n))
    t = np.arange(int(0.5 * RATE)) / RATE
    for start in range(0, n - t.size, RATE // 3):
        hit = np.sin(2 * np.pi * rng.uniform(300, 1200) * t) * np.exp(-t / 0.08)
        out[:, start : start + t.size] += rng.uniform(0.2, 1.0) * hit
    return out * 0.1


def test_reaches_the_loudness_target_under_the_ceiling() -> None:
    done = master.master(strikes(), RATE, target_lufs=-14.0, ceiling_dbtp=-1.5, loop=True)
    assert done.integrated_lufs == pytest.approx(-14.0, abs=0.1)
    assert done.true_peak_dbtp <= -1.5 + 1e-6
    assert loudness.integrated_lufs(done.samples, RATE, loop=True) == pytest.approx(
        done.integrated_lufs, abs=1e-6
    )
    assert done.max_reduction_db > 0


def test_a_quiet_target_needs_no_limiting() -> None:
    done = master.master(strikes(), RATE, target_lufs=-30.0, ceiling_dbtp=-1.0, loop=True)
    assert done.max_reduction_db == 0.0
    assert done.integrated_lufs == pytest.approx(-30.0, abs=0.01)


def test_limiter_gain_never_boosts_and_holds_every_sample_under_the_ceiling() -> None:
    signal = strikes() * 20
    gain = master.limiter_gain_db(signal, RATE, -3.0, loop=False)
    assert gain.max() <= 0.0
    limited = signal * 10 ** (gain / 20)
    assert np.abs(limited).max() <= 10 ** (-3 / 20) + 1e-9


def test_limiter_looks_ahead_across_the_loop_point() -> None:
    signal = np.zeros((2, RATE))
    signal[:, 0] = 2.0  # a peak on the first sample
    looped = master.limiter_gain_db(signal, RATE, 0.0, loop=True)
    open_ended = master.limiter_gain_db(signal, RATE, 0.0, loop=False)
    assert looped[-1] < 0.0  # the gain already falls at the end of the previous lap
    assert open_ended[-1] == 0.0


def test_silence_passes_through() -> None:
    silence = np.zeros((2, RATE))
    done = master.master(silence, RATE, target_lufs=-14.0, ceiling_dbtp=-1.0, loop=True)
    assert done.integrated_lufs == -math.inf
    assert not done.samples.any()
