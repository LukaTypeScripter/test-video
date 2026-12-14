from __future__ import annotations

import struct
from pathlib import Path

import numpy as np
import pytest

from invisible_engine.audio.wav import read_float, write_pcm16
from invisible_engine.io.hashing import config_hash
from invisible_engine.io.motion import read_motion, write_motion


def test_motion_layout_is_little_endian_frames_objects_channels(tmp_path: Path) -> None:
    motion = np.arange(2 * 3 * 4, dtype=np.float64).reshape(2, 3, 4)
    path = tmp_path / "motion.bin"
    write_motion(path, motion)
    raw = path.read_bytes()
    assert len(raw) == 2 * 3 * 4 * 4
    assert raw[:8] == struct.pack("<ff", 0.0, 1.0)
    # frame 1, object 0, channel 0 is element 12
    assert struct.unpack_from("<f", raw, 12 * 4)[0] == 12.0
    np.testing.assert_array_equal(read_motion(path, 2, 3, 4), motion.astype(np.float32))


def test_motion_rejects_bad_input(tmp_path: Path) -> None:
    with pytest.raises(ValueError, match="3-D"):
        write_motion(tmp_path / "m.bin", np.zeros((2, 3)))
    with pytest.raises(ValueError, match="NaN"):
        write_motion(tmp_path / "m.bin", np.full((1, 1, 1), np.nan))
    write_motion(tmp_path / "m.bin", np.zeros((2, 2, 2)))
    with pytest.raises(ValueError, match="expected"):
        read_motion(tmp_path / "m.bin", 2, 2, 3)


def test_wav_round_trip(tmp_path: Path) -> None:
    t = np.arange(4800) / 48000
    signal = np.stack([0.5 * np.sin(2 * np.pi * 440 * t), 0.25 * np.sin(2 * np.pi * 660 * t)])
    path = tmp_path / "a.wav"
    write_pcm16(path, signal, 48000, np.random.default_rng(0))
    rate, back = read_float(path)
    assert rate == 48000
    assert back.shape == signal.shape
    assert np.abs(back - signal).max() < 3 / 32768


def test_config_hash_ignores_names_and_places_only() -> None:
    job = {
        "jobId": "a",
        "outputDir": "x",
        "seed": 1,
        "generator": {"type": "orbit-grid", "rings": 2},
    }
    same = {
        "generator": {"rings": 2, "type": "orbit-grid"},
        "seed": 1,
        "jobId": "b",
        "outputDir": "y",
    }
    other = {**job, "seed": 2}
    assert config_hash(job) == config_hash(same)
    assert config_hash(job) != config_hash(other)
    assert len(config_hash(job)) == 64
