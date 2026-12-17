"""Runs one GeneratorJob: motion.bin, scene.bin, events.json, audio.wav, then result.json last."""

from __future__ import annotations

from pathlib import Path
from typing import Any

import numpy as np

from invisible_engine import ENGINE_VERSION
from invisible_engine.audio import mixer
from invisible_engine.audio.scale import Key
from invisible_engine.audio.wav import write_pcm16
from invisible_engine.contracts import (
    AudioInfo,
    AudioSettings,
    CarSurvivalParams,
    EscapeRingsParams,
    EventsFile,
    GeneratorJob,
    GeneratorResult,
    GlassCountParams,
    MotionManifest,
    OrbitGridParams,
    SortingMachineParams,
    SoundEvent,
    StatesRaceParams,
)
from invisible_engine.generators import (
    car_survival,
    escape_rings,
    glass_count,
    orbit_grid,
    sorting_machine,
    states_race,
)
from invisible_engine.generators.base import GeneratorOutput, Timing
from invisible_engine.io.hashing import config_hash
from invisible_engine.io.jsonio import write_model
from invisible_engine.io.motion import write_motion

MOTION_FILE = "motion.bin"
SCENE_FILE = "scene.bin"
EVENTS_FILE = "events.json"
HEAVY_LIMITING_DB = 6.0
AUDIO_FILE = "audio.wav"
RESULT_FILE = "result.json"
LAYOUT_FILE = "layout.json"


def _run_generator(job: GeneratorJob, timing: Timing) -> GeneratorOutput:
    spec = job.generator  # the union of every generator's parameters, told apart by `type`
    if isinstance(spec, OrbitGridParams):
        return orbit_grid.generate(spec.rings, spec.per_ring, spec.max_radius, timing)
    if isinstance(spec, SortingMachineParams):
        return sorting_machine.generate(spec.algorithm, spec.count, timing)
    if isinstance(spec, EscapeRingsParams):
        return escape_rings.generate(spec.rings, timing)
    if isinstance(spec, StatesRaceParams):
        return states_race.generate(
            list(spec.states), spec.legs, timing, job.width, job.height, job.schema_version
        )
    if isinstance(spec, GlassCountParams):
        return glass_count.generate(
            list(spec.states), timing, job.width, job.height, job.schema_version
        )
    if isinstance(spec, CarSurvivalParams):
        return car_survival.generate(
            list(spec.cars), timing, job.width, job.height, job.schema_version
        )
    raise ValueError(f"No generator for {type(spec).__name__}")


def _design(audio: AudioSettings) -> mixer.SoundDesign:
    design = audio.design
    return mixer.SoundDesign(
        key=Key(tonic=design.key.tonic, scale=design.key.scale),
        material=design.material,
        reverb=design.reverb,
        loudness_lufs=audio.loudness_lufs,
        true_peak_dbtp=audio.true_peak_dbtp,
    )


def _rounded(value: float | None) -> float | None:
    return None if value is None else round(value, 3)


def _manifest(file: str, data: np.ndarray[Any, Any], channels: list[str]) -> MotionManifest:
    frames, objects, _ = data.shape
    return MotionManifest(
        file=file,
        dtype="float32",
        byte_order="little",
        frames=frames,
        objects=objects,
        channels=channels,
    )


def run_generate(job: GeneratorJob, job_json: dict[str, Any]) -> GeneratorResult:
    out = Path(job.output_dir)
    out.mkdir(parents=True, exist_ok=True)
    (out / RESULT_FILE).unlink(missing_ok=True)  # absent until every other file is complete

    timing = Timing(
        fps=job.fps, duration_frames=job.duration_in_frames, loop=job.loop, seed=job.seed
    )
    output = _run_generator(job, timing)
    for name, data in (("motion", output.motion), ("scene", output.scene)):
        if data.shape[0] != job.duration_in_frames:
            raise RuntimeError(
                f"generator made {data.shape[0]} {name} frames, expected {job.duration_in_frames}"
            )
    write_motion(out / MOTION_FILE, output.motion)
    write_motion(out / SCENE_FILE, output.scene)
    (out / LAYOUT_FILE).unlink(missing_ok=True)
    if output.layout is not None:
        write_model(out / LAYOUT_FILE, output.layout)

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
        design=_design(job.audio),
        seed=job.seed,
    )
    write_pcm16(
        out / AUDIO_FILE, stem.samples, stem.sample_rate, np.random.default_rng(job.seed + 1)
    )
    warnings = list(output.warnings)
    if stem.max_reduction_db > HEAVY_LIMITING_DB:
        warnings.append(
            f"the limiter cut peaks by up to {stem.max_reduction_db:.1f} dB to reach "
            f"{job.audio.loudness_lufs:g} LUFS; strikes may sound flattened"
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
        motion=_manifest(MOTION_FILE, output.motion, output.channels),
        scene=_manifest(SCENE_FILE, output.scene, output.scene_channels),
        events_file=EVENTS_FILE,
        event_count=len(output.events),
        audio=AudioInfo(
            file=AUDIO_FILE,
            sample_rate=stem.sample_rate,
            channels=int(stem.samples.shape[0]),
            samples=int(stem.samples.shape[1]),
            peak_dbfs=round(stem.peak_dbfs, 3),
            integrated_lufs=_rounded(stem.integrated_lufs),
            true_peak_dbtp=_rounded(stem.true_peak_dbtp),
            limiter_reduction_db=round(stem.max_reduction_db, 3),
        ),
        loop_closure_error=output.loop_closure_error,
        warnings=warnings,
        layout_file=LAYOUT_FILE if output.layout is not None else None,
    )
    write_model(out / RESULT_FILE, result)
    return result
