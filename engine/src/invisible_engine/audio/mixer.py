"""Renders sound events into a mastered stereo stem, wrapping tails around the loop point.

Generators say what happened (an object passed a point, everything lined up, tension is
building); the sound design decides how that sounds: the key, the material struck and the room.
Event times are in frames and may be fractional, so sounds land on the exact sample.
"""

from __future__ import annotations

import math
from dataclasses import dataclass
from typing import Literal

import numpy as np
from numpy.typing import NDArray

from invisible_engine.audio import loudness, master, reverb, voices
from invisible_engine.audio.scale import Key
from invisible_engine.audio.voices import MaterialName

EventKind = Literal["click", "tick", "chime", "swell", "pop", "shatter"]
SILENCE_DBFS = -120.0
SWELL_SECONDS = 2.6


@dataclass(frozen=True)
class Event:
    frame: float
    kind: EventKind
    value: float
    gain: float
    pan: float


@dataclass(frozen=True)
class SoundDesign:
    key: Key
    material: MaterialName
    reverb: float  # wet level, 0 is dry
    loudness_lufs: float
    true_peak_dbtp: float


@dataclass(frozen=True)
class Stem:
    samples: NDArray[np.float64]  # shape (2, n), float in [-1, 1]
    sample_rate: int
    peak_dbfs: float
    integrated_lufs: float | None  # None for silence
    true_peak_dbtp: float | None
    max_reduction_db: float


def _voice(
    event: Event, design: SoundDesign, sample_rate: int, rng: np.random.Generator
) -> NDArray[np.float64]:
    detune = 2.0 ** (rng.uniform(-4.0, 4.0) / 1200.0)  # +/- 4 cents of humanization
    if event.kind == "tick":
        return voices.struck(
            design.key.note_hz(event.value) * detune,
            sample_rate,
            rng,
            design.material,
            velocity=min(1.0, 0.4 + event.gain),
        )
    if event.kind == "click":
        return voices.click(sample_rate, rng, brightness=event.value)
    if event.kind == "swell":
        return voices.swell(SWELL_SECONDS, sample_rate, rng, design.key.base_hz)
    if event.kind == "pop":
        return voices.pop(design.key.note_hz(event.value) * detune, sample_rate, rng)
    if event.kind == "shatter":
        return voices.shatter(sample_rate, rng, brightness=event.value)
    return _chord(design, sample_rate, rng)


def _chord(design: SoundDesign, sample_rate: int, rng: np.random.Generator) -> NDArray[np.float64]:
    """The payoff: the key's tonic chord struck on long-ringing metal, over a low thump."""
    notes = design.key.chord_hz()
    parts = [
        voices.struck(hz, sample_rate, rng, "metal", velocity=0.9, length_scale=1.3)
        * (1.0 - 0.1 * i)
        for i, hz in enumerate(notes)
    ]
    length = max(p.size for p in parts)
    out = np.zeros(length)
    for part in parts:
        out[: part.size] += part
    low = voices.thump(sample_rate, frequency_hz=design.key.base_hz / 4.0)
    out[: low.size] += 0.8 * low
    peak = float(np.max(np.abs(out)))
    return out / peak if peak > 0 else out


def _add(buffer: NDArray[np.float64], start: int, signal: NDArray[np.float64], loop: bool) -> None:
    """Adds `signal` into `buffer` at `start`, both laid out as [channels, samples].

    Loops wrap the overflow, and anything before the start, around the loop point.
    """
    length = buffer.shape[-1]
    if not loop and start < 0:
        signal = signal[..., -start:]
        start = 0
    samples = signal.shape[-1]
    position = 0
    while position < samples:
        offset = (start + position) % length if loop else start + position
        if offset >= length:
            return
        count = min(samples - position, length - offset)
        buffer[..., offset : offset + count] += signal[..., position : position + count]
        position += count
        if not loop:
            return


def render(
    events: list[Event],
    *,
    fps: int,
    duration_frames: int,
    sample_rate: int,
    loop: bool,
    design: SoundDesign,
    seed: int,
) -> Stem:
    """Mixes every event, adds the room, and masters the stem to the design's loudness."""
    total = round(duration_frames / fps * sample_rate)
    buffer = np.zeros((2, total), dtype=np.float64)
    rng = np.random.default_rng(seed)
    for event in sorted(events, key=lambda e: (e.frame, e.kind, e.value)):
        signal = _voice(event, design, sample_rate, rng)
        signal = signal * event.gain * (1.0 + rng.uniform(-0.05, 0.05))
        angle = (event.pan + 1.0) * np.pi / 4.0  # equal-power pan
        stereo = np.stack([signal * np.cos(angle), signal * np.sin(angle)])
        start = round(event.frame / fps * sample_rate)
        if event.kind == "swell":
            start -= stereo.shape[-1]  # a swell ends on its event
        _add(buffer, start, stereo, loop)

    if total == 0 or not buffer.any():
        return Stem(buffer, sample_rate, SILENCE_DBFS, None, None, 0.0)
    wet = reverb.apply(
        buffer, sample_rate, mix=design.reverb, loop=loop, rng=np.random.default_rng(seed + 2)
    )
    done = master.master(
        wet,
        sample_rate,
        target_lufs=design.loudness_lufs,
        ceiling_dbtp=design.true_peak_dbtp,
        loop=loop,
    )
    if not math.isfinite(done.integrated_lufs):  # too quiet to measure: leave it as it is
        peak = max(loudness.sample_peak_dbfs(wet), SILENCE_DBFS)
        return Stem(wet, sample_rate, peak, None, None, 0.0)
    return Stem(
        samples=done.samples,
        sample_rate=sample_rate,
        peak_dbfs=max(done.sample_peak_dbfs, SILENCE_DBFS),
        integrated_lufs=done.integrated_lufs,
        true_peak_dbtp=done.true_peak_dbtp,
        max_reduction_db=done.max_reduction_db,
    )
