"""16-bit PCM WAV writing with TPDF dither."""

from __future__ import annotations

from pathlib import Path

import numpy as np
from numpy.typing import NDArray
from scipy.io import wavfile


def write_pcm16(
    path: Path, samples: NDArray[np.float64], sample_rate: int, rng: np.random.Generator
) -> None:
    """Writes a (channels, n) float signal in [-1, 1] as 16-bit PCM."""
    scale = 32767.0
    dither = (rng.uniform(-0.5, 0.5, samples.shape) + rng.uniform(-0.5, 0.5, samples.shape)) / scale
    quantized = np.clip(np.round((samples + dither) * scale), -32768, 32767).astype(np.int16)
    path.parent.mkdir(parents=True, exist_ok=True)
    wavfile.write(path, sample_rate, quantized.T.copy())


def read_float(path: Path) -> tuple[int, NDArray[np.float64]]:
    """Reads a WAV file as (sample_rate, (channels, n) float64 in [-1, 1])."""
    sample_rate, data = wavfile.read(path)
    array = np.asarray(data)
    if array.dtype == np.int16:
        floats = array.astype(np.float64) / 32768.0
    elif array.dtype == np.int32:
        floats = array.astype(np.float64) / 2147483648.0
    else:
        floats = array.astype(np.float64)
    if floats.ndim == 1:
        floats = floats[:, np.newaxis]
    return int(sample_rate), floats.T
