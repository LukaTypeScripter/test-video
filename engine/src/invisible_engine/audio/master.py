"""Mastering: bring a mix to a loudness target under a true-peak ceiling.

A gain sets the loudness; a look-ahead peak limiter then holds the peaks under the ceiling. The
limiter's gain falls ahead of a peak at ATTACK_DB_PER_MS and recovers after it at
RELEASE_DB_PER_MS, both linear in decibels. Written as running minima, that needs no
per-sample loop and never lets a sample through above the ceiling.
"""

from __future__ import annotations

import math
from dataclasses import dataclass

import numpy as np
from numpy.typing import NDArray

from invisible_engine.audio import loudness

Signal = NDArray[np.float64]

ATTACK_DB_PER_MS = 4.0
RELEASE_DB_PER_MS = 0.06  # about 100 ms to recover from 6 dB
SAMPLE_PEAK_MARGIN_DB = 0.3  # room for peaks between samples
LOUDNESS_PASSES = 8
CEILING_PASSES = 4
LOUDNESS_TOLERANCE_LU = 0.05


@dataclass(frozen=True)
class Mastered:
    samples: Signal
    integrated_lufs: float  # minus infinity for silence
    true_peak_dbtp: float
    sample_peak_dbfs: float
    max_reduction_db: float  # the deepest the limiter cut, 0 when it never acted


def _db(x: Signal) -> Signal:
    result: Signal = 20.0 * np.log10(np.maximum(x, 1e-12))
    return result


def limiter_gain_db(
    samples: Signal, sample_rate: int, ceiling_dbfs: float, *, loop: bool
) -> Signal:
    """Per-sample gain in dB (at most 0) that keeps every sample at or under the ceiling."""
    n = samples.shape[-1]
    need = np.minimum(0.0, ceiling_dbfs - _db(np.max(np.abs(samples), axis=0)))
    if not np.any(need < 0):
        return np.zeros(n)
    release = RELEASE_DB_PER_MS * 1000.0 / sample_rate  # dB per sample
    attack = ATTACK_DB_PER_MS * 1000.0 / sample_rate
    laps = 3 if loop else 1  # for a loop, work on three laps and keep the middle one
    tiled = np.tile(need, laps)
    index = np.arange(tiled.size, dtype=np.float64)
    # Release: g[i] = min over j <= i of need[j] + release * (i - j).
    held = np.minimum.accumulate(tiled - release * index) + release * index
    # Attack: g[i] = min over j >= i of held[j] + attack * (j - i).
    reverse = (held + attack * index)[::-1]
    gain = np.minimum.accumulate(reverse)[::-1] - attack * index
    gain = np.minimum(gain, 0.0)
    return gain[n : 2 * n] if loop else gain


def _fit_loudness(
    samples: Signal,
    sample_rate: int,
    *,
    target_lufs: float,
    start_lufs: float,
    ceiling_dbfs: float,
    loop: bool,
) -> tuple[Signal, Signal, float]:
    """Finds the gain that, after limiting, reaches the target. Returns signal, limiter gain, LUFS.

    Limiting takes some loudness back, so the gain is refined by secant steps.
    """
    makeup = target_lufs - start_lufs
    tried: list[tuple[float, float]] = []
    out, reduction, measured = samples, np.zeros(samples.shape[-1]), start_lufs
    for _ in range(LOUDNESS_PASSES):
        boosted = samples * 10.0 ** (makeup / 20.0)
        reduction = limiter_gain_db(boosted, sample_rate, ceiling_dbfs, loop=loop)
        out = boosted * 10.0 ** (reduction / 20.0)
        measured = loudness.integrated_lufs(out, sample_rate, loop=loop)
        if abs(target_lufs - measured) <= LOUDNESS_TOLERANCE_LU:
            break
        tried.append((makeup, measured))
        slope = 1.0
        if len(tried) >= 2:
            (m0, l0), (m1, l1) = tried[-2], tried[-1]
            if m1 != m0:
                slope = min(max((l1 - l0) / (m1 - m0), 0.1), 1.0)
        makeup += (target_lufs - measured) / slope
    return out, reduction, measured


def master(
    samples: Signal, sample_rate: int, *, target_lufs: float, ceiling_dbtp: float, loop: bool
) -> Mastered:
    start = loudness.integrated_lufs(samples, sample_rate, loop=loop)
    if not math.isfinite(start):
        return Mastered(samples, -math.inf, -math.inf, -math.inf, 0.0)

    margin = SAMPLE_PEAK_MARGIN_DB
    for _ in range(CEILING_PASSES):
        out, reduction, measured = _fit_loudness(
            samples,
            sample_rate,
            target_lufs=target_lufs,
            start_lufs=start,
            ceiling_dbfs=ceiling_dbtp - margin,
            loop=loop,
        )
        true_peak = loudness.true_peak_dbfs(out, loop=loop)
        if true_peak <= ceiling_dbtp:
            break
        margin += true_peak - ceiling_dbtp + 0.05  # a peak between samples: limit a little lower
    if true_peak > ceiling_dbtp:  # still over after every pass: trim the whole mix
        out = out * 10.0 ** ((ceiling_dbtp - true_peak) / 20.0)
        true_peak = loudness.true_peak_dbfs(out, loop=loop)
        measured = loudness.integrated_lufs(out, sample_rate, loop=loop)
    return Mastered(
        samples=out,
        integrated_lufs=measured,
        true_peak_dbtp=true_peak,
        sample_peak_dbfs=loudness.sample_peak_dbfs(out),
        max_reduction_db=float(-np.min(reduction)) if reduction.size else 0.0,
    )
