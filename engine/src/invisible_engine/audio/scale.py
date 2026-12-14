"""Musical keys, and the mapping from normalized event values to pitches in a key."""

from __future__ import annotations

import math
from dataclasses import dataclass
from typing import Literal

NoteName = Literal["C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"]
ScaleName = Literal["major-pentatonic", "minor-pentatonic"]

NOTE_NAMES: tuple[NoteName, ...] = (
    "C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B",
)  # fmt: skip
SCALES: dict[ScaleName, tuple[int, ...]] = {
    "major-pentatonic": (0, 2, 4, 7, 9),
    "minor-pentatonic": (0, 3, 5, 7, 10),
}
PENTATONIC_MAJOR = SCALES["major-pentatonic"]
C4_HZ = 261.6256


def midi_to_hz(midi: float) -> float:
    return 440.0 * math.exp2((midi - 69.0) / 12.0)


@dataclass(frozen=True)
class Key:
    tonic: NoteName
    scale: ScaleName

    @property
    def base_hz(self) -> float:
        """The tonic between G3 and F#4 (196 to 370 Hz): the lowest note events play."""
        index = NOTE_NAMES.index(self.tonic)
        octave = 4 if index <= NOTE_NAMES.index("F#") else 3
        return midi_to_hz(12 * (octave + 1) + index)

    def note_hz(self, value: float, octaves: int = 3) -> float:
        return value_to_frequency(value, self.base_hz, octaves, SCALES[self.scale])

    def chord_hz(self) -> list[float]:
        """The tonic chord an octave below the event range: root, fifth, octave, third, fifth."""
        third = 4 if 4 in SCALES[self.scale] else 3
        low = self.base_hz / 2.0
        return [low * math.exp2(s / 12.0) for s in (0, 7, 12, 12 + third, 19)]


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
