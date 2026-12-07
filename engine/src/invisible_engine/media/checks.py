"""QA checks on media. Pure functions over parsed probe data, frames and samples.

Thresholds here are starting points. Tune them against real renders and record why.
"""

from __future__ import annotations

import math
from dataclasses import dataclass, field
from typing import Any, Literal

import numpy as np
from numpy.typing import NDArray

from invisible_engine.media.ffmpeg import Analysis, frame_rate

Status = Literal["pass", "warn", "fail"]
Group = Literal["technical", "picture", "audio", "loop"]
Detail = float | int | str | bool


@dataclass(frozen=True)
class Check:
    id: str
    group: Group
    status: Status
    message: str
    details: dict[str, Detail] = field(default_factory=dict)


@dataclass(frozen=True)
class Expected:
    width: int
    height: int
    fps: float
    duration_frames: int
    loop: bool
    has_audio: bool


@dataclass(frozen=True)
class Thresholds:
    loudness_target_lufs: float
    loudness_tolerance_lu: float
    max_silence_s: float
    max_freeze_s: float
    clipping_warn_dbfs: float


@dataclass(frozen=True)
class FileInfo:
    container: str
    video_codec: str
    pixel_format: str
    width: int
    height: int
    fps: float
    frames: int
    duration_s: float
    audio_codec: str | None
    audio_sample_rate: int | None
    audio_channels: int | None
    audio_duration_s: float | None
    size_bytes: int


def num(value: float, digits: int = 4) -> Detail:
    """JSON-safe number: rounds finite values and spells out infinities and NaN."""
    return round(value, digits) if math.isfinite(value) else str(value)


def file_info(probe_json: dict[str, Any], size_bytes: int) -> FileInfo:
    streams: list[dict[str, Any]] = probe_json.get("streams", [])
    fmt: dict[str, Any] = probe_json.get("format", {})
    video = next((s for s in streams if s.get("codec_type") == "video"), None)
    audio = next((s for s in streams if s.get("codec_type") == "audio"), None)
    if video is None:
        raise ValueError("the file has no video stream")
    frames = int(video.get("nb_read_frames") or video.get("nb_frames") or 0)
    duration = float(video.get("duration") or fmt.get("duration") or 0.0)
    return FileInfo(
        container=str(fmt.get("format_name", "")),
        video_codec=str(video.get("codec_name", "")),
        pixel_format=str(video.get("pix_fmt", "")),
        width=int(video.get("width", 0)),
        height=int(video.get("height", 0)),
        fps=frame_rate(video),
        frames=frames,
        duration_s=duration,
        audio_codec=str(audio["codec_name"]) if audio else None,
        audio_sample_rate=int(audio["sample_rate"]) if audio and audio.get("sample_rate") else None,
        audio_channels=int(audio["channels"]) if audio and audio.get("channels") else None,
        audio_duration_s=float(audio["duration"]) if audio and audio.get("duration") else None,
        size_bytes=size_bytes,
    )


def technical_checks(info: FileInfo, expected: Expected) -> list[Check]:
    checks: list[Check] = []

    def add(
        check_id: str, ok: bool, bad: Status, good_msg: str, bad_msg: str, **details: Detail
    ) -> None:
        checks.append(
            Check(
                check_id,
                "technical",
                "pass" if ok else bad,
                good_msg if ok else bad_msg,
                dict(details),
            )
        )

    is_mp4 = "mp4" in info.container.split(",")
    add(
        "container",
        is_mp4,
        "fail",
        "MP4 container",
        f"Container is {info.container}, expected MP4",
        container=info.container,
    )
    add(
        "video-codec",
        info.video_codec == "h264",
        "warn",
        "H.264 video",
        f"Video codec is {info.video_codec}, expected H.264",
        codec=info.video_codec,
    )
    add(
        "pixel-format",
        info.pixel_format == "yuv420p",
        "warn",
        "yuv420p pixels",
        f"Pixel format is {info.pixel_format}; yuv420p plays everywhere",
        pixelFormat=info.pixel_format,
    )
    size_ok = (info.width, info.height) == (expected.width, expected.height)
    add(
        "resolution",
        size_ok,
        "fail",
        f"{info.width}x{info.height}",
        f"{info.width}x{info.height}, expected {expected.width}x{expected.height}",
        width=info.width,
        height=info.height,
    )
    fps_ok = abs(info.fps - expected.fps) < 0.01
    add(
        "frame-rate",
        fps_ok,
        "fail",
        f"{info.fps:g} fps",
        f"{info.fps:g} fps, expected {expected.fps:g}",
        fps=num(info.fps),
    )
    add(
        "frame-count",
        info.frames == expected.duration_frames,
        "fail",
        f"{info.frames} frames",
        f"{info.frames} frames, expected {expected.duration_frames}",
        frames=info.frames,
        expected=expected.duration_frames,
    )

    if expected.has_audio:
        add(
            "audio-stream",
            info.audio_codec is not None,
            "fail",
            f"Audio stream ({info.audio_codec})",
            "No audio stream",
        )
        if info.audio_codec is not None:
            rate_ok = info.audio_sample_rate in (44100, 48000) and info.audio_channels == 2
            add(
                "audio-format",
                rate_ok,
                "warn",
                f"{info.audio_sample_rate} Hz, {info.audio_channels} channels",
                f"{info.audio_sample_rate} Hz, {info.audio_channels} channels; "
                "expected 44.1 or 48 kHz stereo",
                sampleRate=info.audio_sample_rate or 0,
                channels=info.audio_channels or 0,
            )
            if info.audio_duration_s is not None:
                gap = abs(info.audio_duration_s - info.duration_s)
                add(
                    "audio-duration",
                    gap <= 1 / expected.fps + 0.05,
                    "warn",
                    f"Audio and video lengths match within {gap * 1000:.0f} ms",
                    f"Audio is {info.audio_duration_s:.3f} s, video {info.duration_s:.3f} s",
                    differenceSeconds=num(gap),
                )
    return checks


def frame_differences(frames: NDArray[np.uint8]) -> NDArray[np.float64]:
    """Mean absolute difference between consecutive frames, in 8-bit levels."""
    if len(frames) < 2:
        return np.zeros(0)
    as_float = frames.astype(np.float64)
    result: NDArray[np.float64] = np.abs(np.diff(as_float, axis=0)).mean(axis=(1, 2))
    return result


def picture_checks(
    analysis: Analysis, frames: NDArray[np.uint8], expected: Expected, thresholds: Thresholds
) -> list[Check]:
    checks: list[Check] = []
    black_s = sum(min(end, 1e9) - start for start, end in analysis.black)
    checks.append(
        Check(
            "black-frames",
            "picture",
            "pass" if black_s == 0 else ("warn" if black_s <= 0.5 else "fail"),
            "No black frames" if black_s == 0 else f"{black_s:.2f} s of black frames",
            {"blackSeconds": num(black_s), "intervals": len(analysis.black)},
        )
    )

    flat = int((frames.reshape(len(frames), -1).std(axis=1) < 2.0).sum()) if len(frames) else 0
    flat_share = flat / max(len(frames), 1)
    checks.append(
        Check(
            "empty-frames",
            "picture",
            "pass" if flat == 0 else ("warn" if flat_share <= 0.1 else "fail"),
            "Every frame has visible content"
            if flat == 0
            else f"{flat} frames look empty (flat picture)",
            {"emptyFrames": flat, "share": num(flat_share)},
        )
    )

    longest = max((min(end, 1e9) - start for start, end in analysis.freeze), default=0.0)
    checks.append(
        Check(
            "frozen-picture",
            "picture",
            "pass" if not analysis.freeze else "warn",
            f"No still stretch longer than {thresholds.max_freeze_s:g} s"
            if not analysis.freeze
            else f"Picture holds still for {longest:.2f} s",
            {"intervals": len(analysis.freeze), "longestSeconds": num(longest)},
        )
    )

    diffs = frame_differences(frames)
    if len(diffs) > 0:
        typical = float(np.median(diffs))
        opening = float(diffs[: max(1, round(expected.fps / 2))].mean())
        moving = diffs[0] > 0.05 and opening >= 0.25 * typical
        checks.append(
            Check(
                "motion-from-start",
                "picture",
                "pass" if moving else "warn",
                "Motion starts on the first frame"
                if moving
                else "The opening half-second is still or much calmer than the rest",
                {
                    "firstStep": num(float(diffs[0])),
                    "openingMean": num(opening),
                    "typicalStep": num(typical),
                },
            )
        )
    return checks


def audio_checks(analysis: Analysis, thresholds: Thresholds) -> list[Check]:
    checks: list[Check] = []
    lufs = analysis.integrated_lufs
    if lufs is None or not math.isfinite(lufs):
        checks.append(Check("loudness", "audio", "fail", "No measurable loudness", {}))
    else:
        target = thresholds.loudness_target_lufs
        off = lufs - target
        ok = abs(off) <= thresholds.loudness_tolerance_lu
        checks.append(
            Check(
                "loudness",
                "audio",
                "pass" if ok else "warn",
                f"{lufs:.1f} LUFS integrated ({off:+.1f} LU from {target:g})",
                {"integratedLufs": num(lufs, 2), "offsetLu": num(off, 2)},
            )
        )
    peak = analysis.true_peak_dbfs
    if peak is not None:
        ok = peak <= thresholds.clipping_warn_dbfs
        checks.append(
            Check(
                "true-peak",
                "audio",
                "pass" if ok else "warn",
                f"True peak {peak:.1f} dBFS"
                if ok
                else f"True peak {peak:.1f} dBFS is above {thresholds.clipping_warn_dbfs:g} dBFS",
                {"truePeakDbfs": num(peak, 2)},
            )
        )
    longest = max((min(end, 1e9) - start for start, end in analysis.silence), default=0.0)
    checks.append(
        Check(
            "silence",
            "audio",
            "pass" if not analysis.silence else "warn",
            f"No silence longer than {thresholds.max_silence_s:g} s"
            if not analysis.silence
            else f"Silent for {longest:.2f} s",
            {"intervals": len(analysis.silence), "longestSeconds": num(longest)},
        )
    )
    return checks


def loop_picture_check(frames: NDArray[np.uint8]) -> Check:
    """Compares the jump from the last frame back to the first with the typical frame step."""
    diffs = frame_differences(frames)
    if len(diffs) == 0:
        return Check("loop-picture-seam", "loop", "fail", "Too few frames to judge the loop", {})
    typical = float(np.median(diffs))
    seam = float(np.abs(frames[0].astype(np.float64) - frames[-1].astype(np.float64)).mean())
    ratio = seam / max(typical, 0.05)
    status: Status = "pass" if ratio <= 2.5 else ("warn" if ratio <= 5 else "fail")
    return Check(
        "loop-picture-seam",
        "loop",
        status,
        f"Last frame to first is {ratio:.2f} times a typical frame step",
        {"seamStep": num(seam), "typicalStep": num(typical), "ratio": num(ratio, 3)},
    )


def loop_audio_checks(
    samples: NDArray[np.float64], sample_rate: int, expected: Expected
) -> list[Check]:
    """Checks the generated (pre-encoding) soundtrack: exact length and a click-free seam."""
    target = round(expected.duration_frames / expected.fps * sample_rate)
    length = samples.shape[1]
    checks = [
        Check(
            "loop-audio-length",
            "loop",
            "pass" if abs(length - target) <= 1 else "fail",
            f"{length} samples for {expected.duration_frames} frames"
            if abs(length - target) <= 1
            else f"{length} samples, expected {target}",
            {"samples": length, "expected": target},
        )
    ]
    if length < 2:
        return checks
    steps = np.abs(np.diff(samples, axis=1))
    typical = float(np.quantile(steps, 0.999))
    jump = float(np.abs(samples[:, 0] - samples[:, -1]).max())
    ok = jump <= max(typical, 1e-4)
    checks.append(
        Check(
            "loop-audio-seam",
            "loop",
            "pass" if ok else "warn",
            "No click where the sound wraps"
            if ok
            else "The sound jumps where it wraps; a click is likely",
            {"seamJump": num(jump, 6), "step999": num(typical, 6)},
        )
    )
    return checks
