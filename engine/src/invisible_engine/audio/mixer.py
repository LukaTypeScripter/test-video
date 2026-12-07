"""Renders sound events into a stereo stem, wrapping tails around the loop point."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Literal

import numpy as np
from numpy.typing import NDArray

from invisible_engine.audio import voices
from invisible_engine.audio.scale import value_to_frequency

EventKind = Literal["click", "tick", "chime"]
SILENCE_DBFS = -120.0


@dataclass(frozen=True)
class Event:
    frame: int
    kind: EventKind
    value: float
    gain: float
    pan: float


@dataclass(frozen=True)
class Stem:
    samples: NDArray[np.float64]  # shape (2, n), float in [-1, 1]
    sample_rate: int
    peak_dbfs: float


def _voice(event: Event, sample_rate: int, rng: np.random.Generator) -> NDArray[np.float64]:
    detune = 2.0 ** (rng.uniform(-4.0, 4.0) / 1200.0)  # +/- 4 cents of humanization
    if event.kind == "tick":
        return voices.tick(value_to_frequency(event.value) * detune, sample_rate)
    if event.kind == "click":
        return voices.click(sample_rate, rng, brightness=event.value)
    return voices.chime(value_to_frequency(event.value, base_hz=130.8128) * detune, sample_rate)


def _add(buffer: NDArray[np.float64], start: int, signal: NDArray[np.float64], loop: bool) -> None:
    """Adds `signal` into `buffer` at `start`, both laid out as [channels, samples].

    Loops wrap the overflow to the beginning.
    """
    length = buffer.shape[-1]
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
    peak_dbfs: float,
    seed: int,
) -> Stem:
    """Mixes all events into a stereo stem as long as the video, normalized to `peak_dbfs`."""
    total = round(duration_frames / fps * sample_rate)
    buffer = np.zeros((2, total), dtype=np.float64)
    rng = np.random.default_rng(seed)
    for event in sorted(events, key=lambda e: (e.frame, e.kind, e.value)):
        signal = _voice(event, sample_rate, rng) * event.gain * (1.0 + rng.uniform(-0.05, 0.05))
        angle = (event.pan + 1.0) * np.pi / 4.0  # equal-power pan
        stereo = np.stack([signal * np.cos(angle), signal * np.sin(angle)])
        start = round(event.frame / fps * sample_rate)
        _add(buffer, start, stereo, loop)

    peak = float(np.max(np.abs(buffer))) if total else 0.0
    if peak <= 0.0:
        return Stem(samples=buffer, sample_rate=sample_rate, peak_dbfs=SILENCE_DBFS)
    buffer *= 10.0 ** (peak_dbfs / 20.0) / peak
    return Stem(samples=buffer, sample_rate=sample_rate, peak_dbfs=peak_dbfs)
