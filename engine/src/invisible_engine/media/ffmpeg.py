"""Thin wrappers around ffprobe and FFmpeg. Tool paths come from the QA job, never from PATH."""

from __future__ import annotations

import json
import re
import subprocess
from dataclasses import dataclass, field
from fractions import Fraction
from pathlib import Path
from typing import Any

import numpy as np
from numpy.typing import NDArray

_TIMEOUT_S = 600


def _run(args: list[str]) -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        args,
        capture_output=True,
        encoding="utf-8",
        errors="replace",
        timeout=_TIMEOUT_S,
        check=False,
    )


def _run_binary(args: list[str]) -> subprocess.CompletedProcess[bytes]:
    return subprocess.run(args, capture_output=True, timeout=_TIMEOUT_S, check=False)


def tool_version(binary: str) -> str:
    result = _run([binary, "-hide_banner", "-version"])
    first = result.stdout.splitlines()[0] if result.stdout else "unknown"
    match = re.search(r"version (\S+)", first)
    return match.group(1) if match else first


def probe(ffprobe: str, path: Path) -> dict[str, Any]:
    """Streams and format with frame counts (decodes the file once)."""
    result = _run(
        [
            ffprobe,
            "-v",
            "error",
            "-count_frames",
            "-show_streams",
            "-show_format",
            "-of",
            "json",
            str(path),
        ]
    )
    if result.returncode != 0:
        raise RuntimeError(f"ffprobe failed: {result.stderr.strip()}")
    data: dict[str, Any] = json.loads(result.stdout)
    return data


def frame_rate(stream: dict[str, Any]) -> float:
    return float(Fraction(str(stream.get("avg_frame_rate") or stream.get("r_frame_rate") or "0/1")))


@dataclass
class Analysis:
    black: list[tuple[float, float]] = field(default_factory=list)
    freeze: list[tuple[float, float]] = field(default_factory=list)
    silence: list[tuple[float, float]] = field(default_factory=list)
    max_volume_db: float | None = None
    integrated_lufs: float | None = None
    true_peak_dbfs: float | None = None


def _intervals(log: str, start_key: str, end_key: str) -> list[tuple[float, float]]:
    starts = [float(v) for v in re.findall(rf"{start_key}[:=]\s*(-?[\d.]+)", log)]
    ends = [float(v) for v in re.findall(rf"{end_key}[:=]\s*(-?[\d.]+)", log)]
    pairs = list(zip(starts, ends, strict=False))
    if len(starts) > len(ends):  # an interval still open at the end of the file
        pairs.append((starts[-1], float("inf")))
    return pairs


def analyze(
    ffmpeg: str, path: Path, *, has_audio: bool, max_freeze_s: float, max_silence_s: float
) -> Analysis:
    """One decoding pass with blackdetect, freezedetect, silencedetect, volumedetect and ebur128."""
    video = (
        f"[0:v]blackdetect=d=0.1:pix_th=0.02:pic_th=0.98,freezedetect=n=-60dB:d={max_freeze_s}[v]"
    )
    graph = video
    maps = ["-map", "[v]"]
    if has_audio:
        graph += (
            f";[0:a]silencedetect=n=-50dB:d={max_silence_s},volumedetect,"
            "ebur128=peak=true:framelog=quiet[a]"
        )
        maps += ["-map", "[a]"]
    result = _run(
        [
            ffmpeg,
            "-hide_banner",
            "-nostats",
            "-i",
            str(path),
            "-filter_complex",
            graph,
            *maps,
            "-f",
            "null",
            "-",
        ]
    )
    if result.returncode != 0:
        raise RuntimeError(f"ffmpeg analysis failed: {result.stderr.strip()[-2000:]}")
    log = result.stderr
    analysis = Analysis(
        black=_intervals(log, "black_start", "black_end"),
        freeze=_intervals(log, "lavfi.freezedetect.freeze_start", "lavfi.freezedetect.freeze_end"),
    )
    if has_audio:
        analysis.silence = _intervals(log, "silence_start", "silence_end")
        if m := re.search(r"max_volume:\s*(-?[\d.]+|-inf) dB", log):
            analysis.max_volume_db = float(m.group(1))
        summary = log[log.rfind("Summary:") :] if "Summary:" in log else ""
        if m := re.search(r"I:\s*(-?[\d.]+|-inf) LUFS", summary):
            analysis.integrated_lufs = float(m.group(1))
        if m := re.search(r"Peak:\s*(-?[\d.]+|-inf) dBFS", summary):
            analysis.true_peak_dbfs = float(m.group(1))
    return analysis


def gray_frames(ffmpeg: str, path: Path, width: int = 135, height: int = 240) -> NDArray[np.uint8]:
    """Decodes every frame as a small grayscale image: [frames, height, width]."""
    result = _run_binary(
        [
            ffmpeg,
            "-v",
            "error",
            "-i",
            str(path),
            "-vf",
            f"scale={width}:{height},format=gray",
            "-f",
            "rawvideo",
            "-pix_fmt",
            "gray",
            "-",
        ]
    )
    if result.returncode != 0:
        raise RuntimeError(
            f"frame decoding failed: {result.stderr.decode(errors='replace')[-1000:]}"
        )
    data = np.frombuffer(result.stdout, dtype=np.uint8)
    frame_size = width * height
    if data.size % frame_size != 0:
        raise RuntimeError("decoded frame data has an unexpected size")
    return data.reshape(-1, height, width)
