"""Synthesis voices. Each returns a mono float64 signal at peak level about 1."""

from __future__ import annotations

import numpy as np
from numpy.typing import NDArray
from scipy.signal import butter, sosfilt

Signal = NDArray[np.float64]


def _time(duration_s: float, sample_rate: int) -> Signal:
    return np.arange(int(duration_s * sample_rate), dtype=np.float64) / sample_rate


def _attack(t: Signal, seconds: float) -> Signal:
    return np.minimum(t / seconds, 1.0)


def tick(frequency_hz: float, sample_rate: int) -> Signal:
    """A short pitched tick: a sine with a fast decay and a brief second harmonic."""
    t = _time(0.12, sample_rate)
    envelope = _attack(t, 0.002) * np.exp(-t / 0.028)
    tone = np.sin(2 * np.pi * frequency_hz * t)
    overtone = 0.35 * np.sin(2 * np.pi * 2 * frequency_hz * t) * np.exp(-t / 0.008)
    return envelope * (tone + overtone) / 1.35


def click(sample_rate: int, rng: np.random.Generator, brightness: float = 0.5) -> Signal:
    """A short band-passed noise burst. Brightness in [0, 1] moves the band up."""
    t = _time(0.015, sample_rate)
    low = 1200.0 + 1800.0 * brightness
    high = min(low * 3.0, 0.45 * sample_rate)
    sos = butter(2, [low, high], btype="bandpass", fs=sample_rate, output="sos")
    noise = rng.standard_normal(t.size)
    burst = np.asarray(sosfilt(sos, noise), dtype=np.float64) * np.exp(-t / 0.0035)
    peak = float(np.max(np.abs(burst)))
    return burst / peak if peak > 0 else burst


def chime(frequency_hz: float, sample_rate: int) -> Signal:
    """A bell-like FM chime with a long, soft decay."""
    t = _time(1.8, sample_rate)
    index = 2.4 * np.exp(-t / 0.35)
    modulator = index * np.sin(2 * np.pi * frequency_hz * 3.5 * t)
    carrier = np.sin(2 * np.pi * frequency_hz * t + modulator)
    return _attack(t, 0.004) * np.exp(-t / 0.65) * carrier
