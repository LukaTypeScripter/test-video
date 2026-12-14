"""Runs media QA for one MediaQaJob and builds the MediaQaResult."""

from __future__ import annotations

from datetime import UTC, datetime
from pathlib import Path

from invisible_engine.audio.wav import read_float
from invisible_engine.contracts import (
    FileMetadata,
    MediaQaJob,
    MediaQaResult,
    QaCheck,
)
from invisible_engine.media import ffmpeg
from invisible_engine.media.checks import (
    Check,
    Expected,
    FileInfo,
    Thresholds,
    audio_checks,
    file_info,
    loop_audio_checks,
    loop_picture_check,
    picture_checks,
    technical_checks,
)
from invisible_engine.progress import stage


def _expected(job: MediaQaJob) -> Expected:
    e = job.expected
    return Expected(
        width=e.width,
        height=e.height,
        fps=float(e.fps),
        duration_frames=e.duration_in_frames,
        loop=e.loop,
        has_audio=e.has_audio,
    )


def _thresholds(job: MediaQaJob) -> Thresholds:
    t = job.thresholds
    return Thresholds(
        loudness_target_lufs=t.loudness_target_lufs,
        loudness_tolerance_lu=t.loudness_tolerance_lu,
        max_silence_s=t.max_silence_seconds,
        max_freeze_s=t.max_freeze_seconds,
        clipping_warn_dbfs=t.clipping_warn_dbfs,
    )


def _metadata(info: FileInfo) -> FileMetadata:
    return FileMetadata(
        container=info.container,
        video_codec=info.video_codec,
        width=info.width,
        height=info.height,
        fps=info.fps,
        frames=info.frames,
        duration_seconds=info.duration_s,
        audio_codec=info.audio_codec,
        audio_sample_rate=info.audio_sample_rate,
        audio_channels=info.audio_channels,
        audio_duration_seconds=info.audio_duration_s,
        size_bytes=info.size_bytes,
    )


def _to_model(check: Check) -> QaCheck:
    return QaCheck.model_validate(
        {
            "id": check.id,
            "group": check.group,
            "status": check.status,
            "message": check.message,
            "details": check.details,
        }
    )


def run_media_qa(job: MediaQaJob) -> MediaQaResult:
    render = Path(job.render_path)
    expected = _expected(job)
    thresholds = _thresholds(job)
    tools = {
        "ffmpeg": ffmpeg.tool_version(job.ffmpeg_path),
        "ffprobe": ffmpeg.tool_version(job.ffprobe_path),
    }
    stage("qa: tool versions read")
    checks: list[Check] = []
    info: FileInfo | None = None

    if not render.is_file():
        checks.append(Check("file-exists", "technical", "fail", f"No file at {render}"))
    else:
        try:
            info = file_info(ffmpeg.probe(job.ffprobe_path, render), render.stat().st_size)
        except (RuntimeError, ValueError) as error:
            checks.append(Check("file-readable", "technical", "fail", str(error)))
        stage("qa: probe done")

    if info is not None:
        checks.extend(technical_checks(info, expected))
        if job.mode == "full":
            has_audio = expected.has_audio and info.audio_codec is not None
            analysis = ffmpeg.analyze(
                job.ffmpeg_path,
                render,
                has_audio=has_audio,
                max_freeze_s=thresholds.max_freeze_s,
                max_silence_s=thresholds.max_silence_s,
            )
            stage("qa: picture and audio analysis done")
            frames = ffmpeg.gray_frames(job.ffmpeg_path, render)
            stage(f"qa: {len(frames)} frames decoded for picture checks")
            checks.extend(picture_checks(analysis, frames, expected, thresholds))
            if has_audio:
                checks.extend(audio_checks(analysis, thresholds))
            if expected.loop:
                checks.append(loop_picture_check(frames))
                if job.generated_audio_path is not None:
                    sample_rate, samples = read_float(Path(job.generated_audio_path.root))
                    checks.extend(loop_audio_checks(samples, sample_rate, expected))

    return MediaQaResult(
        schema_version=job.schema_version,
        job_id=job.job_id,
        render_path=str(render),
        checked_at=datetime.now(UTC).isoformat(timespec="seconds"),
        tools=tools,
        file=_metadata(info) if info is not None else None,
        checks=[_to_model(c) for c in checks],
    )
