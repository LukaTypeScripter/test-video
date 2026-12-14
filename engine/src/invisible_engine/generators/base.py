"""What every generator returns."""

from __future__ import annotations

from dataclasses import dataclass, field

import numpy as np
from numpy.typing import NDArray
from pydantic import BaseModel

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
    scene: NDArray[np.float32]  # whole-frame values such as camera zoom: [frames, 1, channels]
    scene_channels: list[str]
    events: list[Event]
    loop_closure_error: float
    warnings: list[str] = field(default_factory=list)
    layout: BaseModel | None = None  # static data some generators write as layout.json
