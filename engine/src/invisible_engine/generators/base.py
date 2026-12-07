"""What every generator returns."""

from __future__ import annotations

from dataclasses import dataclass, field

import numpy as np
from numpy.typing import NDArray

from invisible_engine.audio.mixer import Event


@dataclass(frozen=True)
class Timing:
    fps: int
    duration_frames: int
    loop: bool
    seed: int


@dataclass
class GeneratorOutput:
    motion: NDArray[np.float32]  # [frames, objects, channels]
    channels: list[str]
    events: list[Event]
    loop_closure_error: float
    warnings: list[str] = field(default_factory=list)
