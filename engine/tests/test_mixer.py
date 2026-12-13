from __future__ import annotations

import numpy as np
import pytest

from invisible_engine.audio import loudness, mixer
from invisible_engine.audio.mixer import Event, SoundDesign, Stem
from invisible_engine.audio.scale import Key

FPS = 30
FRAMES = 90
RATE = 48000


def design(reverb: float = 0.0) -> SoundDesign:
    return SoundDesign(
        key=Key("D", "major-pentatonic"),
        material="glass",
        reverb=reverb,
        loudness_lufs=-14.0,
        true_peak_dbtp=-1.5,
    )


def render(events: list[Event], *, loop: bool = True, seed: int = 1, reverb: float = 0.0) -> Stem:
    return mixer.render(
        events,
        fps=FPS,
        duration_frames=FRAMES,
        sample_rate=RATE,
        loop=loop,
        design=design(reverb),
        seed=seed,
    )


TICK = Event(frame=0, kind="tick", value=0.5, gain=0.5, pan=0.0)


def test_length_is_exactly_the_video_length() -> None:
    assert render([TICK]).samples.shape == (2, FRAMES * RATE // FPS)


def test_mastered_to_the_loudness_target_under_the_ceiling() -> None:
    events = [
        Event(frame=f, kind="tick", value=(f % 7) / 6, gain=0.5, pan=0.0) for f in range(0, 90, 9)
    ]
    chord = Event(frame=45, kind="chime", value=0.0, gain=0.8, pan=0.0)
    stem = render([*events, chord], reverb=0.3)
    assert stem.integrated_lufs == pytest.approx(-14.0, abs=0.1)
    assert stem.true_peak_dbtp is not None and stem.true_peak_dbtp <= -1.5 + 1e-6
    assert loudness.integrated_lufs(stem.samples, RATE, loop=True) == pytest.approx(-14.0, abs=0.1)


def test_tail_wraps_to_the_start_when_looping() -> None:
    late = Event(frame=FRAMES - 1, kind="chime", value=0.0, gain=1.0, pan=0.0)
    looped = render([late], loop=True)
    open_ended = render([late], loop=False)
    assert np.abs(looped.samples[:, :4800]).max() > 0.01
    assert np.abs(open_ended.samples[:, :4800]).max() == 0.0


def test_silence() -> None:
    stem = render([])
    assert stem.peak_dbfs == mixer.SILENCE_DBFS
    assert stem.integrated_lufs is None and stem.true_peak_dbtp is None
    assert not stem.samples.any()


def test_is_deterministic_per_seed() -> None:
    events = [TICK, Event(frame=30, kind="click", value=0.7, gain=0.4, pan=0.3)]
    np.testing.assert_array_equal(render(events).samples, render(events).samples)
    assert not np.array_equal(render(events, seed=1).samples, render(events, seed=2).samples)


def test_hard_left_pan_leaves_the_right_channel_silent() -> None:
    stem = render([Event(frame=0, kind="tick", value=0.5, gain=0.5, pan=-1.0)])
    assert np.abs(stem.samples[1]).max() < 1e-9
    assert np.abs(stem.samples[0]).max() > 0.5


def test_fractional_frames_land_on_the_exact_sample() -> None:
    stem = render([Event(frame=10.5, kind="tick", value=0.5, gain=0.5, pan=0.0)], loop=False)
    onset = round(10.5 / FPS * RATE)
    assert not stem.samples[:, :onset].any()
    assert np.abs(stem.samples[:, onset : onset + 48]).max() > 0


def test_swell_ends_on_its_event_and_wraps_before_the_start() -> None:
    sync = 15  # half a second in: most of the 2.6 s riser comes from the end of the loop
    stem = render([Event(frame=sync, kind="swell", value=0.0, gain=0.5, pan=0.0)], loop=True)
    end = round(sync / FPS * RATE)
    before = np.abs(stem.samples[:, end - 2400 : end]).max()
    after = np.abs(stem.samples[:, end + 240 : end + 4800]).max()
    assert after < 1e-6 < before
    assert np.abs(stem.samples[:, -4800:]).max() > 0  # the build-up wrapped to the loop's end


@pytest.mark.parametrize("kind", ["pop", "shatter"])
def test_bumper_pops_and_glass_shatters_sound_and_stay_in_range(kind: str) -> None:
    stem = render([Event(frame=10.0, kind=kind, value=0.7, gain=0.8, pan=0.3)], loop=True)  # type: ignore[arg-type]
    assert np.abs(stem.samples).max() > 0.0
    assert np.isfinite(stem.samples).all()
    assert stem.integrated_lufs is not None
