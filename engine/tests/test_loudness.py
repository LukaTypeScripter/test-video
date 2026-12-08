from __future__ import annotations

import math

import numpy as np
import pytest

from invisible_engine.audio import loudness

RATE = 48000


def sine(hz: float, dbfs: float, seconds: float = 3.0, phase: float = 0.0) -> np.ndarray:
    t = np.arange(int(seconds * RATE)) / RATE
    return 10 ** (dbfs / 20) * np.sin(2 * np.pi * hz * t + phase)


def test_k_weighting_matches_the_coefficients_printed_in_bs1770() -> None:
    sos = loudness.k_weighting_sos(48000)
    np.testing.assert_allclose(
        sos[0], [1.53512485958697, -2.69169618940638, 1.19839281085285, 1.0,
                 -1.69065929318241, 0.73248077421585], atol=1e-6)  # fmt: skip
    np.testing.assert_allclose(
        sos[1], [1.0, -2.0, 1.0, 1.0, -1.99004745483398, 0.99007225036621], atol=1e-6
    )


@pytest.mark.parametrize("loop", [True, False])
def test_stereo_1khz_tone_at_minus_20_dbfs_reads_minus_20_lufs(loop: bool) -> None:
    tone = sine(1000, -20)
    lufs = loudness.integrated_lufs(np.stack([tone, tone]), RATE, loop=loop)
    assert lufs == pytest.approx(-20.0, abs=0.05)


def test_full_scale_tone_in_one_channel_reads_minus_3_lufs() -> None:
    tone = sine(1000, 0)
    lufs = loudness.integrated_lufs(np.stack([tone, np.zeros_like(tone)]), RATE, loop=True)
    assert lufs == pytest.approx(-3.01, abs=0.05)


def test_silence_and_sound_below_the_absolute_gate_have_no_loudness() -> None:
    assert loudness.integrated_lufs(np.zeros((2, RATE)), RATE, loop=True) == -math.inf
    quiet = sine(1000, -85)
    assert loudness.integrated_lufs(np.stack([quiet, quiet]), RATE, loop=False) == -math.inf


def test_relative_gate_ignores_a_long_quiet_stretch() -> None:
    # 2 s at -20 then 8 s at -45: the quiet blocks pass the absolute gate (-70) but not the
    # relative one. Without it the reading would be about -27 LUFS. Of the 400 ms blocks that
    # pass, 17 are all tone and 3 straddle its end (75, 50 and 25 % tone): 18.5 tone-blocks in 20.
    tone = np.concatenate([sine(1000, -20, 2.0), sine(1000, -45, 8.0)])
    lufs = loudness.integrated_lufs(np.stack([tone, tone]), RATE, loop=False)
    assert lufs == pytest.approx(-20.0 + 10 * math.log10(18.5 / 20), abs=0.03)


def test_true_peak_finds_the_peak_between_samples() -> None:
    # A quarter-rate sine sampled 45 degrees off its crests: samples reach only 0.707.
    tone = sine(RATE / 4, 0, 0.5, phase=np.pi / 4)
    stereo = np.stack([tone, tone])
    assert loudness.sample_peak_dbfs(stereo) == pytest.approx(-3.01, abs=0.05)
    assert loudness.true_peak_dbfs(stereo, loop=True) == pytest.approx(0.0, abs=0.3)
