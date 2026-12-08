from __future__ import annotations

import numpy as np
import pytest

from invisible_engine.audio import reverb, voices
from invisible_engine.audio.scale import Key

RATE = 48000


def rng(seed: int = 1) -> np.random.Generator:
    return np.random.default_rng(seed)


def dominant_hz(signal: np.ndarray, seconds: float = 0.4) -> float:
    part = signal[: int(seconds * RATE)] * np.hanning(int(seconds * RATE))
    spectrum = np.abs(np.fft.rfft(part))
    return float(np.fft.rfftfreq(part.size, 1 / RATE)[np.argmax(spectrum)])


@pytest.mark.parametrize("material", ["glass", "wood", "metal"])
def test_struck_object_rings_at_its_pitch(material: voices.MaterialName) -> None:
    signal = voices.struck(440.0, RATE, rng(), material)
    assert np.all(np.isfinite(signal))
    assert np.abs(signal).max() == pytest.approx(1.0)
    assert abs(signal[0]) < 0.05  # no click on the first sample
    assert dominant_hz(signal) == pytest.approx(440.0, rel=0.03)


def test_materials_differ_and_strikes_vary_a_little() -> None:
    glass = voices.struck(440.0, RATE, rng(), "glass")
    wood = voices.struck(440.0, RATE, rng(), "wood")
    assert wood.size < glass.size  # wood dies away sooner
    again = voices.struck(440.0, RATE, rng(), "glass")
    other = voices.struck(440.0, RATE, rng(2), "glass")
    np.testing.assert_array_equal(glass, again)
    assert not np.array_equal(glass, other)


def test_swell_builds_and_stops_dead() -> None:
    signal = voices.swell(2.0, RATE, rng(), 220.0)
    quarter = signal.size // 4
    assert np.abs(signal[-quarter:]).mean() > 10 * np.abs(signal[:quarter]).mean()
    assert abs(signal[-1]) < 1e-3


def test_key_spans_three_octaves_from_a_tonic_in_the_middle_register() -> None:
    for tonic in ("C", "F#", "G", "B"):
        key = Key(tonic, "major-pentatonic")
        assert 190.0 < key.base_hz < 375.0
        assert key.note_hz(0.0) == pytest.approx(key.base_hz)
        assert key.note_hz(1.0) == pytest.approx(key.base_hz * 2 ** (33 / 12))
    minor = Key("A", "minor-pentatonic").chord_hz()
    assert minor[3] / minor[0] == pytest.approx(2 ** (15 / 12))  # a minor third above the octave


def test_reverb_impulse_has_unit_energy_and_decorrelated_sides() -> None:
    ir = reverb.impulse_response(RATE, rng())
    np.testing.assert_allclose(np.sum(ir**2, axis=1), 1.0)
    assert abs(np.corrcoef(ir[0], ir[1])[0, 1]) < 0.3


def test_reverb_tail_wraps_around_the_loop() -> None:
    dry = np.zeros((2, RATE * 3))
    dry[:, -10] = 1.0  # an impulse just before the loop point
    looped = reverb.apply(dry, RATE, mix=0.3, loop=True, rng=rng())
    open_ended = reverb.apply(dry, RATE, mix=0.3, loop=False, rng=rng())
    assert np.abs(looped[:, : RATE // 2]).max() > 1e-3
    assert np.abs(open_ended[:, : RATE // 2]).max() < 1e-12  # FFT round-off only
    np.testing.assert_array_equal(reverb.apply(dry, RATE, mix=0.0, loop=True, rng=rng()), dry)
