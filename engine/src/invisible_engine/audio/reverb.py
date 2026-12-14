"""A synthesized room: convolution with a generated stereo impulse response.

The impulse response is decaying noise with a few early reflections. Low, middle and high bands
die away at different rates, as in a real room, where air and surfaces soak up highs first.
With `loop=True` the convolution is circular, so the reverb tail at the end of the loop rings on
into its start and the seam stays smooth.
"""

from __future__ import annotations

import numpy as np
from numpy.typing import NDArray
from scipy.signal import butter, fftconvolve, sosfilt

Signal = NDArray[np.float64]

PREDELAY_S = 0.018
BUILD_UP_S = 0.025  # the diffuse tail fades in over this time
BAND_EDGES_HZ = (450.0, 4000.0)
RT60_S = (2.0, 1.6, 0.8)  # low, middle and high bands
EARLY_REFLECTIONS = 7


def impulse_response(sample_rate: int, rng: np.random.Generator) -> Signal:
    """Stereo impulse response [2, n] with unit energy per channel (left and right decorrelated)."""
    length = int((max(RT60_S) + PREDELAY_S) * sample_rate)
    t = np.arange(length, dtype=np.float64) / sample_rate
    low_sos = butter(2, BAND_EDGES_HZ[0], btype="lowpass", fs=sample_rate, output="sos")
    mid_sos = butter(2, BAND_EDGES_HZ, btype="bandpass", fs=sample_rate, output="sos")
    high_sos = butter(2, BAND_EDGES_HZ[1], btype="highpass", fs=sample_rate, output="sos")
    after = np.clip((t - PREDELAY_S) / BUILD_UP_S, 0.0, 1.0)
    channels = []
    for _ in range(2):
        noise = rng.standard_normal(length)
        tail = np.zeros(length)
        for sos, rt60 in zip((low_sos, mid_sos, high_sos), RT60_S, strict=True):
            band = np.asarray(sosfilt(sos, noise), dtype=np.float64)
            tail += band * np.exp(-6.91 * np.maximum(t - PREDELAY_S, 0.0) / rt60)
        ir = tail * after
        for _ in range(EARLY_REFLECTIONS):
            delay = rng.uniform(0.004, PREDELAY_S + 0.04)
            index = int(delay * sample_rate)
            ir[index] += rng.uniform(0.3, 0.9) * np.exp(-delay / 0.05) * rng.choice((-1.0, 1.0))
        channels.append(ir / np.sqrt(np.sum(ir**2)))
    return np.stack(channels)


def _fold(full: Signal, length: int) -> Signal:
    """Wraps everything past `length` back onto the start (circular convolution)."""
    out = full[..., :length].copy()
    for start in range(length, full.shape[-1], length):
        chunk = full[..., start : start + length]
        out[..., : chunk.shape[-1]] += chunk
    return out


def apply(
    dry: Signal, sample_rate: int, *, mix: float, loop: bool, rng: np.random.Generator
) -> Signal:
    """Adds a reverb of level `mix` (0 is dry) to a stereo signal [2, n]."""
    if mix <= 0 or dry.shape[-1] == 0:
        return dry
    ir = impulse_response(sample_rate, rng)
    mono = dry.mean(axis=0)
    length = dry.shape[-1]
    wet = np.stack([np.asarray(fftconvolve(mono, ir[c]), dtype=np.float64) for c in range(2)])
    wet = _fold(wet, length) if loop else wet[..., :length]
    return dry + mix * wet
