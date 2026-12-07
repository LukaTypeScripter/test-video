from __future__ import annotations

import numpy as np

from invisible_engine.audio import mixer
from invisible_engine.audio.mixer import Event, Stem

FPS = 30
FRAMES = 90
RATE = 48000


def render(events: list[Event], *, loop: bool = True, seed: int = 1) -> Stem:
    return mixer.render(
        events,
        fps=FPS,
        duration_frames=FRAMES,
        sample_rate=RATE,
        loop=loop,
        peak_dbfs=-1.0,
        seed=seed,
    )


TICK = Event(frame=0, kind="tick", value=0.5, gain=0.5, pan=0.0)


def test_length_is_exactly_the_video_length() -> None:
    assert render([TICK]).samples.shape == (2, FRAMES * RATE // FPS)


def test_peak_is_normalized() -> None:
    stem = render([TICK])
    assert np.isclose(np.abs(stem.samples).max(), 10 ** (-1 / 20))
    assert stem.peak_dbfs == -1.0


def test_tail_wraps_to_the_start_when_looping() -> None:
    late = Event(frame=FRAMES - 1, kind="chime", value=0.0, gain=1.0, pan=0.0)
    looped = render([late], loop=True)
    open_ended = render([late], loop=False)
    assert np.abs(looped.samples[:, :4800]).max() > 0.01
    assert np.abs(open_ended.samples[:, :4800]).max() == 0.0


def test_silence() -> None:
    stem = render([])
    assert stem.peak_dbfs == mixer.SILENCE_DBFS
    assert not stem.samples.any()


def test_is_deterministic_per_seed() -> None:
    events = [TICK, Event(frame=30, kind="click", value=0.7, gain=0.4, pan=0.3)]
    np.testing.assert_array_equal(render(events).samples, render(events).samples)
    assert not np.array_equal(render(events, seed=1).samples, render(events, seed=2).samples)


def test_hard_left_pan_leaves_the_right_channel_silent() -> None:
    stem = render([Event(frame=0, kind="tick", value=0.5, gain=0.5, pan=-1.0)])
    assert np.abs(stem.samples[1]).max() < 1e-9
    assert np.abs(stem.samples[0]).max() > 0.5
