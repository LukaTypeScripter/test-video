from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pytest
from conftest import load_fixture

from invisible_engine.audio.wav import read_float
from invisible_engine.cli import main
from invisible_engine.contracts import EventsFile, GeneratorJob, GeneratorResult, StatesRaceLayout
from invisible_engine.contracts.models import Channel
from invisible_engine.generate import run_generate
from invisible_engine.io.jsonio import read_model


def job_json(out: Path, **changes: Any) -> dict[str, Any]:
    data = load_fixture("generator-job.valid.json") | {"outputDir": str(out)}
    return data | changes


def generate(out: Path, **changes: Any) -> GeneratorResult:
    data = job_json(out, **changes)
    return run_generate(GeneratorJob.model_validate(data), data)


def test_writes_every_file_and_a_valid_result(tmp_path: Path) -> None:
    result = generate(tmp_path)
    assert read_model(tmp_path / "result.json", GeneratorResult) == result
    frames, objects = 60, 4 * 6
    assert result.motion.frames == frames and result.motion.objects == objects
    assert (tmp_path / "motion.bin").stat().st_size == frames * objects * 5 * 4
    assert result.scene.channels == [Channel("zoom"), Channel("flash"), Channel("wave")]
    assert (tmp_path / "scene.bin").stat().st_size == frames * 1 * 3 * 4
    events = read_model(tmp_path / "events.json", EventsFile)
    assert len(events.events) == result.event_count == 1 + 2 + 3 + 4 + 1
    rate, samples = read_float(tmp_path / "audio.wav")
    assert rate == 48000 and samples.shape == (2, 96000)
    assert result.audio.samples == 96000
    assert result.audio.integrated_lufs == pytest.approx(-14.0, abs=0.2)
    assert result.audio.true_peak_dbtp is not None and result.audio.true_peak_dbtp <= -1.5
    assert result.loop_closure_error < 1e-9


def test_result_uses_contract_field_names(tmp_path: Path) -> None:
    generate(tmp_path)
    raw = json.loads((tmp_path / "result.json").read_text(encoding="utf-8"))
    assert {"schemaVersion", "jobId", "configHash", "durationInFrames", "loopClosureError"} <= set(
        raw
    )
    assert raw["motion"]["byteOrder"] == "little"
    assert {"integratedLufs", "truePeakDbtp", "limiterReductionDb"} <= set(raw["audio"])
    assert raw["generator"] == {"type": "orbit-grid", "rings": 4, "perRing": 6, "maxRadius": 2.2}


def test_same_job_gives_identical_files(tmp_path: Path) -> None:
    a = generate(tmp_path / "a", jobId="first")
    b = generate(tmp_path / "b", jobId="second")
    assert a.config_hash == b.config_hash
    for name in ("motion.bin", "events.json", "audio.wav"):
        assert (tmp_path / "a" / name).read_bytes() == (tmp_path / "b" / name).read_bytes()
    c = generate(tmp_path / "c", seed=8)
    assert c.config_hash != a.config_hash


def test_cli_generate_and_bad_config(tmp_path: Path, capsys: Any) -> None:
    config = tmp_path / "job.json"
    config.write_text(json.dumps(job_json(tmp_path / "out")), encoding="utf-8")
    assert main(["generate", "--config", str(config)]) == 0
    assert "generated S0001-gen" in capsys.readouterr().out

    bad = tmp_path / "bad.json"
    bad.write_text(json.dumps(load_fixture("generator-job.invalid-range.json")), encoding="utf-8")
    assert main(["generate", "--config", str(bad)]) == 2


def test_generates_a_sorting_machine(tmp_path: Path) -> None:
    spec = {"type": "sorting-machine", "algorithm": "bitonic", "count": 16}
    result = generate(tmp_path, generator=spec, durationInFrames=300)
    assert result.generator.model_dump(by_alias=True) == spec
    assert result.motion.objects == 16 and result.motion.frames == 300
    names = ["x", "y", "z", "length", "pop", "glow"]
    assert result.motion.channels == [Channel(n) for n in names]
    assert (tmp_path / "motion.bin").stat().st_size == 300 * 16 * len(names) * 4
    assert result.audio.integrated_lufs == pytest.approx(-14.0, abs=0.2)
    assert result.loop_closure_error < 1e-9


def test_generates_escape_rings(tmp_path: Path) -> None:
    spec = {"type": "escape-rings", "rings": 4}
    result = generate(tmp_path, generator=spec, durationInFrames=300)
    assert result.generator.model_dump(by_alias=True) == spec
    assert result.motion.objects == 5 and result.motion.frames == 300
    names = ["x", "y", "radius", "angle", "gap", "draw", "shatter", "glow"]
    assert result.motion.channels == [Channel(n) for n in names]
    assert (tmp_path / "motion.bin").stat().st_size == 300 * 5 * len(names) * 4
    assert result.audio.integrated_lufs == pytest.approx(-14.0, abs=0.2)
    assert result.loop_closure_error < 1e-9


def test_generates_a_states_race_with_its_layout(tmp_path: Path) -> None:
    spec = {"type": "states-race", "states": ["TX", "CA", "FL", "NY"], "legs": 2}
    result = generate(tmp_path, generator=spec, durationInFrames=900)
    assert result.generator.model_dump(by_alias=True) == spec
    assert result.motion.objects == 4 and result.motion.frames == 900
    assert result.layout_file is not None
    layout = read_model(tmp_path / str(result.layout_file.root), StatesRaceLayout)
    assert [e.code for e in layout.entrants] == spec["states"]
    assert len(layout.legs) == 2 and layout.standings[0] == layout.winner
    assert result.loop_closure_error < 1e-9


def test_other_generators_write_no_layout(tmp_path: Path) -> None:
    result = generate(
        tmp_path, generator={"type": "escape-rings", "rings": 3}, durationInFrames=450
    )
    assert result.layout_file is None
    assert not (tmp_path / "layout.json").exists()
