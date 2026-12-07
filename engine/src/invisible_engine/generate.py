"""Runs one GeneratorJob: motion.bin, events.json, audio.wav, then result.json last."""

from __future__ import annotations

from pathlib import Path
from typing import Any

import numpy as np

from invisible_engine import ENGINE_VERSION
from invisible_engine.audio import mixer
from invisible_engine.audio.wav import write_pcm16
from invisible_engine.contracts import (
    AudioInfo,
    EventsFile,
    GeneratorJob,
    GeneratorResult,
    MotionManifest,
    OrbitGridParams,
    SoundEvent,
)
from invisible_engine.generators import orbit_grid
from invisible_engine.generators.base import GeneratorOutput, Timing
from invisible_engine.io.hashing import config_hash
from invisible_engine.io.jsonio import write_model
from invisible_engine.io.motion import write_motion

MOTION_FILE = "motion.bin"
EVENTS_FILE = "events.json"
AUDIO_FILE = "audio.wav"
RESULT_FILE = "result.json"


def _run_generator(job: GeneratorJob, timing: Timing) -> GeneratorOutput:
    spec = job.generator.root  # GeneratorSpec is the discriminated union of generator parameters
    if isinstance(spec, OrbitGridParams):
        return orbit_grid.generate(spec.rings, spec.per_ring, spec.max_radius, timing)
    raise ValueError(f"No generator for {type(spec).__name__}")


def run_generate(job: GeneratorJob, job_json: dict[str, Any]) -> GeneratorResult:
    out = Path(job.output_dir)
    out.mkdir(parents=True, exist_ok=True)
    (out / RESULT_FILE).unlink(missing_ok=True)  # absent until every other file is complete

    timing = Timing(
        fps=job.fps, duration_frames=job.duration_in_frames, loop=job.loop, seed=job.seed
    )
    output = _run_generator(job, timing)
    frames, objects, _channels = output.motion.shape
    if frames != job.duration_in_frames:
        raise RuntimeError(f"generator made {frames} frames, expected {job.duration_in_frames}")
    write_motion(out / MOTION_FILE, output.motion)

    events = EventsFile(
        schema_version=job.schema_version,
        events=[
            SoundEvent(frame=e.frame, kind=e.kind, value=e.value, gain=e.gain, pan=e.pan)
            for e in output.events
        ],
    )
    write_model(out / EVENTS_FILE, events)

    stem = mixer.render(
        output.events,
        fps=job.fps,
        duration_frames=job.duration_in_frames,
        sample_rate=job.audio.sample_rate,
        loop=job.loop,
        peak_dbfs=job.audio.peak_dbfs,
        seed=job.seed,
    )
    write_pcm16(
        out / AUDIO_FILE, stem.samples, stem.sample_rate, np.random.default_rng(job.seed + 1)
    )

    result = GeneratorResult(
        schema_version=job.schema_version,
        job_id=job.job_id,
        engine_version=ENGINE_VERSION,
        config_hash=config_hash(job_json),
        generator=job.generator,
        fps=job.fps,
        duration_in_frames=job.duration_in_frames,
        width=job.width,
        height=job.height,
        loop=job.loop,
        motion=MotionManifest(
            file=MOTION_FILE,
            dtype="float32",
            byte_order="little",
            frames=frames,
            objects=objects,
            channels=output.channels,
        ),
        events_file=EVENTS_FILE,
        event_count=len(output.events),
        audio=AudioInfo(
            file=AUDIO_FILE,
            sample_rate=stem.sample_rate,
            channels=int(stem.samples.shape[0]),
            samples=int(stem.samples.shape[1]),
            peak_dbfs=stem.peak_dbfs,
        ),
        loop_closure_error=output.loop_closure_error,
        warnings=output.warnings,
    )
    write_model(out / RESULT_FILE, result)
    return result
