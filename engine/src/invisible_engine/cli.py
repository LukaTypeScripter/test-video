"""Command line: python -m invisible_engine <generate|qa|version> [--config job.json].

Each command imports only what it needs. Loading scipy.signal for the sound voices took 28 s of a
43 s start-up on the production machine, and QA does not use it.
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from typing import Any

from invisible_engine import ENGINE_VERSION
from invisible_engine.progress import stage


def _parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(prog="invisible_engine")
    commands = parser.add_subparsers(dest="command", required=True)
    for name, help_text in (
        ("generate", "run a GeneratorJob"),
        ("qa", "run a MediaQaJob"),
    ):
        command = commands.add_parser(name, help=help_text)
        command.add_argument("--config", required=True, type=Path, help="job JSON file")
    commands.add_parser("version", help="print the engine version")
    return parser


def _generate(data: dict[str, Any]) -> str:
    from invisible_engine.contracts import GeneratorJob
    from invisible_engine.generate import run_generate

    stage("generate: modules loaded")
    job = GeneratorJob.model_validate(data)
    result = run_generate(job, data)
    stage("generate: done")
    return (
        f"generated {result.job_id}: {result.motion.frames} frames, "
        f"{result.motion.objects} objects, {result.event_count} events, "
        f"loop closure {result.loop_closure_error:.2e}"
    )


def _qa(data: dict[str, Any]) -> str:
    from invisible_engine.contracts import MediaQaJob
    from invisible_engine.io.jsonio import write_model
    from invisible_engine.media.qa import run_media_qa

    stage("qa: modules loaded")
    job = MediaQaJob.model_validate(data)
    result = run_media_qa(job)
    write_model(Path(job.output_path), result)
    stage("qa: done")
    statuses = [check.status for check in result.checks]
    return (
        f"qa {result.job_id}: {statuses.count('pass')} pass, "
        f"{statuses.count('warn')} warn, {statuses.count('fail')} fail"
    )


def main(argv: list[str] | None = None) -> int:
    args = _parser().parse_args(argv)
    if args.command == "version":
        print(ENGINE_VERSION)
        return 0

    from pydantic import ValidationError

    config: Path = args.config
    try:
        data = json.loads(config.read_text(encoding="utf-8"))
        print(_generate(data) if args.command == "generate" else _qa(data))
    except (OSError, json.JSONDecodeError, ValidationError) as error:
        print(f"{config}: {error}", file=sys.stderr)
        return 2
    return 0
