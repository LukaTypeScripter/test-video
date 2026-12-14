"""Loudness and true peak, following ITU-R BS.1770-4 (the measure YouTube and FFmpeg's ebur128 use).

Signals are float arrays laid out as [channels, samples]. With `loop=True` the signal is treated as
one period of a loop: filters start in their steady state and measuring blocks wrap around the end.
"""

from __future__ import annotations

import math

import numpy as np
from numpy.typing import NDArray
from scipy.signal import resample_poly, sosfilt

Signal = NDArray[np.float64]

ABSOLUTE_GATE_LUFS = -70.0
RELATIVE_GATE_LU = -10.0
BLOCK_S = 0.4
STEP_S = 0.1


def k_weighting_sos(sample_rate: int) -> NDArray[np.float64]:
    """The two K-weighting stages as second-order sections, for any sample rate.

    Derived from the analog prototype (as in libebur128); at 48 kHz it reproduces the coefficients
    printed in BS.1770-4.
    """
    # Stage 1: high shelf, about +4 dB above 1.7 kHz (head effects).
    f0, gain_db, q = 1681.974450955533, 3.999843853973347, 0.7071752369554196
    k = math.tan(math.pi * f0 / sample_rate)
    vh = 10.0 ** (gain_db / 20.0)
    vb = vh**0.4996667741545416
    a0 = 1.0 + k / q + k * k
    shelf = [
        (vh + vb * k / q + k * k) / a0,
        2.0 * (k * k - vh) / a0,
        (vh - vb * k / q + k * k) / a0,
        1.0,
        2.0 * (k * k - 1.0) / a0,
        (1.0 - k / q + k * k) / a0,
    ]
    # Stage 2: the RLB high-pass at about 38 Hz.
    f0, q = 38.13547087602444, 0.5003270373238773
    k = math.tan(math.pi * f0 / sample_rate)
    a0 = 1.0 + k / q + k * k
    high_pass = [1.0, -2.0, 1.0, 1.0, 2.0 * (k * k - 1.0) / a0, (1.0 - k / q + k * k) / a0]
    return np.array([shelf, high_pass], dtype=np.float64)


def k_weight(samples: Signal, sample_rate: int, *, loop: bool) -> Signal:
    sos = k_weighting_sos(sample_rate)
    if not loop:
        return np.asarray(sosfilt(sos, samples, axis=-1), dtype=np.float64)
    # Run one lap first so the filters are in their steady state when the measured lap starts.
    n = samples.shape[-1]
    twice = np.concatenate([samples, samples], axis=-1)
    return np.asarray(sosfilt(sos, twice, axis=-1), dtype=np.float64)[..., n:]


def _block_powers(weighted: Signal, sample_rate: int, *, loop: bool) -> Signal:
    """Mean square per 400 ms block (75 % overlap), summed over channels (all weights 1)."""
    power = np.sum(weighted**2, axis=0)
    n = power.size
    block = round(BLOCK_S * sample_rate)
    step = round(STEP_S * sample_rate)
    if n == 0:
        return np.zeros(0)
    if n < block:
        return np.array([float(power.mean())])
    if loop:
        extended = np.concatenate([power, power[:block]])
        starts = np.arange(0, n, step)
    else:
        extended = power
        starts = np.arange(0, n - block + 1, step)
    cumulative = np.concatenate([[0.0], np.cumsum(extended)])
    result: Signal = (cumulative[starts + block] - cumulative[starts]) / block
    return result


def _to_lufs(mean_square: float) -> float:
    return -0.691 + 10.0 * math.log10(mean_square) if mean_square > 0 else -math.inf


def integrated_lufs(samples: Signal, sample_rate: int, *, loop: bool) -> float:
    """Gated integrated loudness in LUFS; minus infinity for silence."""
    blocks = _block_powers(k_weight(samples, sample_rate, loop=loop), sample_rate, loop=loop)
    absolute = blocks[blocks > 10.0 ** ((ABSOLUTE_GATE_LUFS + 0.691) / 10.0)]
    if absolute.size == 0:
        return -math.inf
    relative_gate = _to_lufs(float(absolute.mean())) + RELATIVE_GATE_LU
    gated = absolute[absolute > 10.0 ** ((relative_gate + 0.691) / 10.0)]
    return _to_lufs(float(gated.mean())) if gated.size else -math.inf


def true_peak_dbfs(samples: Signal, *, loop: bool) -> float:
    """Peak of the signal upsampled 4x, which catches peaks between samples."""
    pad = 32
    if loop and samples.shape[-1] > pad:
        context = np.concatenate([samples[..., -pad:], samples, samples[..., :pad]], axis=-1)
    else:
        context = samples
    upsampled = resample_poly(context, 4, 1, axis=-1)
    peak = float(np.max(np.abs(upsampled))) if upsampled.size else 0.0
    return 20.0 * math.log10(peak) if peak > 0 else -math.inf


def sample_peak_dbfs(samples: Signal) -> float:
    peak = float(np.max(np.abs(samples))) if samples.size else 0.0
    return 20.0 * math.log10(peak) if peak > 0 else -math.inf
