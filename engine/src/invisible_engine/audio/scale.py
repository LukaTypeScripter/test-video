"""Maps normalized event values to musical pitches."""

from __future__ import annotations

import math

PENTATONIC_MAJOR = (0, 2, 4, 7, 9)
C4_HZ = 261.6256


def value_to_frequency(
    value: float,
    base_hz: float = C4_HZ,
    octaves: int = 3,
    scale: tuple[int, ...] = PENTATONIC_MAJOR,
) -> float:
    """Maps a value in [0, 1] to a note of the scale, spread over `octaves` octaves.

    A pentatonic scale keeps overlapping notes consonant.
    """
    if not 0.0 <= value <= 1.0:
        raise ValueError(f"value must be in [0, 1], got {value}")
    steps = len(scale) * octaves
    index = min(round(value * (steps - 1)), steps - 1)
    semitones = 12 * (index // len(scale)) + scale[index % len(scale)]
    return base_hz * math.exp2(semitones / 12.0)
