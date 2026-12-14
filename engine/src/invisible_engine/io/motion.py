"""Baked motion data: little-endian float32, laid out as [frames][objects][channels]."""

from __future__ import annotations

from pathlib import Path

import numpy as np
from numpy.typing import NDArray


def write_motion(path: Path, motion: NDArray[np.floating]) -> None:
    if motion.ndim != 3:
        raise ValueError(
            f"motion must be 3-D [frames, objects, channels], got shape {motion.shape}"
        )
    if not np.all(np.isfinite(motion)):
        raise ValueError("motion contains NaN or infinite values")
    path.parent.mkdir(parents=True, exist_ok=True)
    temp = path.with_suffix(path.suffix + ".tmp")
    motion.astype("<f4").tofile(temp)
    temp.replace(path)


def read_motion(path: Path, frames: int, objects: int, channels: int) -> NDArray[np.float32]:
    data = np.fromfile(path, dtype="<f4")
    expected = frames * objects * channels
    if data.size != expected:
        raise ValueError(f"{path} holds {data.size} values, expected {expected}")
    return data.reshape(frames, objects, channels)
