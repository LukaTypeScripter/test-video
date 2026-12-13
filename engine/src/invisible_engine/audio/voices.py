"""Synthesis voices. Each returns a mono float64 signal at peak level about 1.

Struck objects use modal synthesis: a strike excites a few resonant modes, each a sine at a
fixed ratio of the fundamental that decays at its own rate. The ratios and decay times are what
make glass sound like glass and wood like wood. A short burst of filtered noise adds the contact.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Literal

import numpy as np
from numpy.typing import NDArray
from scipy.signal import butter, sosfilt

Signal = NDArray[np.float64]
MaterialName = Literal["glass", "wood", "metal"]


@dataclass(frozen=True)
class Material:
    ratios: tuple[float, ...]  # mode frequency / fundamental
    decays_s: tuple[float, ...]  # time constant of each mode at 440 Hz
    amps: tuple[float, ...]
    contact_s: float  # time constant of the contact noise
    contact_level: float
    shimmer: float  # level of a slightly detuned twin of the fundamental (beating)
    length_s: float


MATERIALS: dict[MaterialName, Material] = {
    # A free glass bar: inharmonic, bright, a clear ring.
    "glass": Material(
        ratios=(1.0, 2.756, 5.404, 8.933),
        decays_s=(0.55, 0.28, 0.14, 0.07),
        amps=(1.0, 0.42, 0.2, 0.1),
        contact_s=0.0016,
        contact_level=0.3,
        shimmer=0.0,
        length_s=2.2,
    ),
    # A tuned wooden bar (marimba-like 1 : 4 : 10): warm and short.
    "wood": Material(
        ratios=(1.0, 3.93, 9.54),
        decays_s=(0.22, 0.05, 0.02),
        amps=(1.0, 0.32, 0.12),
        contact_s=0.0025,
        contact_level=0.45,
        shimmer=0.0,
        length_s=1.0,
    ),
    # A metal bar (vibraphone-like): long, with a slow shimmer.
    "metal": Material(
        ratios=(1.0, 3.98, 9.95),
        decays_s=(1.3, 0.45, 0.16),
        amps=(1.0, 0.3, 0.12),
        contact_s=0.0012,
        contact_level=0.18,
        shimmer=0.35,
        length_s=4.0,
    ),
}


def _time(duration_s: float, sample_rate: int) -> Signal:
    return np.arange(int(duration_s * sample_rate), dtype=np.float64) / sample_rate


def _attack(t: Signal, seconds: float) -> Signal:
    return np.minimum(t / seconds, 1.0)


def _normalized(signal: Signal) -> Signal:
    peak = float(np.max(np.abs(signal))) if signal.size else 0.0
    return signal / peak if peak > 0 else signal


def _contact(
    t: Signal, sample_rate: int, rng: np.random.Generator, center_hz: float, seconds: float
) -> Signal:
    low = min(max(center_hz / 2.0, 200.0), 0.2 * sample_rate)
    high = min(max(center_hz * 2.0, low * 1.5), 0.45 * sample_rate)
    sos = butter(2, [low, high], btype="bandpass", fs=sample_rate, output="sos")
    count = min(t.size, int(seconds * 8 * sample_rate))
    burst = np.zeros(t.size)
    burst[:count] = np.asarray(sosfilt(sos, rng.standard_normal(count)), dtype=np.float64)
    return _normalized(burst * np.exp(-t / seconds))


def struck(
    frequency_hz: float,
    sample_rate: int,
    rng: np.random.Generator,
    material: MaterialName = "glass",
    velocity: float = 0.7,
    length_scale: float = 1.0,
) -> Signal:
    """A struck object at `frequency_hz`. Harder strikes (velocity near 1) sound brighter.

    Every strike varies a little (mode tuning, levels), as real strikes do.
    """
    m = MATERIALS[material]
    t = _time(m.length_s * length_scale, sample_rate)
    # Higher notes ring for less time, as small objects do.
    pitch_decay = (440.0 / frequency_hz) ** 0.4
    nyquist_guard = 0.45 * sample_rate
    out = np.zeros(t.size)
    for k, (ratio, decay, amp) in enumerate(zip(m.ratios, m.decays_s, m.amps, strict=True)):
        mode_hz = frequency_hz * ratio * (1.0 + (rng.uniform(-0.003, 0.003) if k else 0.0))
        if mode_hz >= nyquist_guard:
            break
        level = amp * (0.45 + 0.55 * velocity) ** k * rng.uniform(0.9, 1.1)
        tau = decay * pitch_decay * length_scale
        out += level * np.sin(2 * np.pi * mode_hz * t) * np.exp(-t / tau)
    if m.shimmer > 0:
        twin_hz = frequency_hz * (1.0 + 1.6 / max(frequency_hz, 1.0))  # beats at about 1.6 Hz
        tau = m.decays_s[0] * pitch_decay * length_scale
        out += m.shimmer * np.sin(2 * np.pi * twin_hz * t) * np.exp(-t / tau)
    out = _normalized(out)
    if m.contact_level > 0:
        center = min(frequency_hz * 4.0 * (0.6 + 0.8 * velocity), 0.4 * sample_rate)
        contact = _contact(t, sample_rate, rng, center, m.contact_s)
        out = out + m.contact_level * velocity * contact
    # A 0.5 ms fade-in keeps the onset free of a click without softening the strike.
    return _normalized(out * _attack(t, 0.0005))


def thump(sample_rate: int, frequency_hz: float = 55.0) -> Signal:
    """A soft low impact: a sine that drops in pitch, for weight under a chord."""
    t = _time(0.45, sample_rate)
    hz = frequency_hz * (1.0 + 0.6 * np.exp(-t / 0.03))
    phase = 2 * np.pi * np.cumsum(hz) / sample_rate
    return _normalized(np.sin(phase) * _attack(t, 0.002) * np.exp(-t / 0.12))


def swell(seconds: float, sample_rate: int, rng: np.random.Generator, tonic_hz: float) -> Signal:
    """A riser that builds over `seconds` and stops dead at its end.

    Bands of noise light up from low to high while a soft tone glides up an octave to the tonic.
    """
    t = _time(seconds, sample_rate)
    s = t / seconds
    noise = rng.standard_normal(t.size)
    centers = np.geomspace(300.0, min(6000.0, 0.3 * sample_rate), 7)
    air = np.zeros(t.size)
    for i, center in enumerate(centers):
        sos = butter(
            2, [center / 1.5, center * 1.5], btype="bandpass", fs=sample_rate, output="sos"
        )
        band = np.asarray(sosfilt(sos, noise), dtype=np.float64)
        band /= max(float(np.std(band)), 1e-12)
        peak_at = 0.3 + 0.7 * i / (len(centers) - 1)
        air += band * np.exp(-(((s - peak_at) / 0.25) ** 2))
    air /= max(float(np.max(np.abs(air))), 1e-12)
    glide_hz = (tonic_hz / 2.0) * np.exp2(s)
    tone = np.sin(2 * np.pi * np.cumsum(glide_hz) / sample_rate) * s**2
    body = (0.75 * air + 0.35 * tone) * s**2.2
    fade = np.clip((t[-1] - t) / 0.004, 0.0, 1.0) if t.size else t  # a 4 ms cut at the end
    return _normalized(body * fade)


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
    return _normalized(burst)


def pop(frequency_hz: float, sample_rate: int, rng: np.random.Generator) -> Signal:
    """A bumper's kick: a bright tone that drops into its pitch, a short body an octave down and
    a snap on top."""
    t = _time(0.35, sample_rate)
    hz = frequency_hz * (1.0 + 0.9 * np.exp(-t / 0.018))
    phase = 2 * np.pi * np.cumsum(hz) / sample_rate
    out = np.sin(phase) * np.exp(-t / 0.09) + 0.6 * np.sin(phase / 2.0) * np.exp(-t / 0.05)
    snap = click(sample_rate, rng, brightness=0.9)
    out[: snap.size] += 0.5 * snap
    return _normalized(out * _attack(t, 0.0008))


def shatter(sample_rate: int, rng: np.random.Generator, brightness: float = 0.7) -> Signal:
    """Glass breaking: a crack of high noise, then a shower of small shards ringing out, densest
    at first. Brightness in [0, 1] raises the shards."""
    t = _time(0.9, sample_rate)
    sos = butter(2, 2500.0, btype="highpass", fs=sample_rate, output="sos")
    crack = np.asarray(sosfilt(sos, rng.standard_normal(t.size)), dtype=np.float64)
    out = 0.9 * _normalized(crack) * np.exp(-t / 0.05)
    for _ in range(14):
        hz = min(rng.uniform(1800.0, 5200.0) * (0.8 + 0.4 * brightness), 0.2 * sample_rate)
        at = int(rng.uniform(0.0, 1.0) ** 1.5 * 0.25 * sample_rate)
        shard = struck(hz, sample_rate, rng, "glass", velocity=0.8, length_scale=0.25)
        count = min(shard.size, t.size - at)
        out[at : at + count] += rng.uniform(0.25, 0.6) * shard[:count]
    return _normalized(out * _attack(t, 0.0005))
