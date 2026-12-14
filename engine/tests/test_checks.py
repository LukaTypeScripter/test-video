from __future__ import annotations

from typing import Any

import numpy as np
from numpy.typing import NDArray

from invisible_engine.media.checks import (
    Expected,
    Thresholds,
    audio_checks,
    file_info,
    loop_audio_checks,
    loop_picture_check,
    picture_checks,
    technical_checks,
)
from invisible_engine.media.ffmpeg import Analysis, _intervals

EXPECTED = Expected(width=1080, height=1920, fps=30, duration_frames=90, loop=True, has_audio=True)
THRESHOLDS = Thresholds(
    loudness_target_lufs=-14,
    loudness_tolerance_lu=3,
    max_silence_s=2,
    max_freeze_s=1,
    clipping_warn_dbfs=-0.5,
)


def probe(**video: Any) -> dict[str, Any]:
    stream = {
        "codec_type": "video",
        "codec_name": "h264",
        "pix_fmt": "yuv420p",
        "width": 1080,
        "height": 1920,
        "avg_frame_rate": "30/1",
        "nb_read_frames": "90",
        "duration": "3.000000",
    } | video
    audio = {
        "codec_type": "audio",
        "codec_name": "aac",
        "sample_rate": "48000",
        "channels": 2,
        "duration": "3.008000",
    }
    return {"streams": [stream, audio], "format": {"format_name": "mov,mp4,m4a,3gp,3g2,mj2"}}


def statuses(checks: list[Any]) -> dict[str, str]:
    return {c.id: c.status for c in checks}


def test_matching_file_passes_every_technical_check() -> None:
    result = statuses(technical_checks(file_info(probe(), 1000), EXPECTED))
    assert set(result.values()) == {"pass"}
    assert {"container", "resolution", "frame-rate", "frame-count", "audio-stream"} <= set(result)


def test_wrong_size_frames_and_missing_audio_fail() -> None:
    data = probe(width=720, nb_read_frames="89")
    data["streams"] = data["streams"][:1]
    result = statuses(technical_checks(file_info(data, 1000), EXPECTED))
    assert result["resolution"] == "fail"
    assert result["frame-count"] == "fail"
    assert result["audio-stream"] == "fail"


def ring_frames(count: int, jump_at_end: bool = False) -> NDArray[np.uint8]:
    """A bright dot circling once per `count` frames; optionally the path does not close."""
    frames = np.full((count, 64, 64), 20, dtype=np.uint8)
    for i in range(count):
        turn = i / count if not jump_at_end else i / (count * 2)
        x = int(32 + 20 * np.cos(2 * np.pi * turn))
        y = int(32 + 20 * np.sin(2 * np.pi * turn))
        frames[i, y - 3 : y + 3, x - 3 : x + 3] = 230
    return frames


def test_closed_loop_passes_and_open_loop_fails() -> None:
    assert loop_picture_check(ring_frames(60)).status == "pass"
    assert loop_picture_check(ring_frames(60, jump_at_end=True)).status == "fail"


def test_picture_checks_find_still_and_empty_frames() -> None:
    moving = picture_checks(Analysis(), ring_frames(60), EXPECTED, THRESHOLDS)
    assert statuses(moving) == {
        "black-frames": "pass",
        "empty-frames": "pass",
        "frozen-picture": "pass",
        "motion-from-start": "pass",
    }
    still = np.full((60, 64, 64), 20, dtype=np.uint8)
    flat = statuses(picture_checks(Analysis(freeze=[(0.0, 2.0)]), still, EXPECTED, THRESHOLDS))
    assert flat["empty-frames"] == "fail"
    assert flat["frozen-picture"] == "warn"
    assert flat["motion-from-start"] == "warn"


def test_audio_checks() -> None:
    good = statuses(audio_checks(Analysis(integrated_lufs=-15.0, true_peak_dbfs=-1.2), THRESHOLDS))
    assert good == {"loudness": "pass", "true-peak": "pass", "silence": "pass"}
    quiet = statuses(
        audio_checks(
            Analysis(integrated_lufs=-31.0, true_peak_dbfs=-0.1, silence=[(1.0, 4.0)]), THRESHOLDS
        )
    )
    assert quiet == {"loudness": "warn", "true-peak": "warn", "silence": "warn"}
    assert statuses(audio_checks(Analysis(), THRESHOLDS))["loudness"] == "fail"


def test_loop_audio_checks() -> None:
    n = 90 * 48000 // 30
    t = np.arange(n) / 48000
    whole_cycles = np.stack([np.sin(2 * np.pi * 440 * t)] * 2) * 0.5  # 1320 cycles: closes
    assert statuses(loop_audio_checks(whole_cycles, 48000, EXPECTED)) == {
        "loop-audio-length": "pass",
        "loop-audio-seam": "pass",
    }
    step = whole_cycles.copy()
    step[:, -100:] = 0.9  # a jump right at the wrap
    assert statuses(loop_audio_checks(step, 48000, EXPECTED))["loop-audio-seam"] == "warn"
    assert (
        statuses(loop_audio_checks(whole_cycles[:, :-500], 48000, EXPECTED))["loop-audio-length"]
        == "fail"
    )


def test_interval_parsing_handles_open_intervals() -> None:
    log = (
        "[blackdetect @ 0x1] black_start:0 black_end:0.4 black_duration:0.4\n"
        "[silencedetect @ 0x2] silence_start: 1.5\n"
        "[silencedetect @ 0x2] silence_end: 3.5 | silence_duration: 2\n"
        "[silencedetect @ 0x2] silence_start: 9.25\n"
    )
    assert _intervals(log, "black_start", "black_end") == [(0.0, 0.4)]
    silence = _intervals(log, "silence_start", "silence_end")
    assert silence[0] == (1.5, 3.5)
    assert silence[1][0] == 9.25 and silence[1][1] == float("inf")
