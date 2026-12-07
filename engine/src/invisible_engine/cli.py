"""Command line: python -m invisible_engine <generate|qa|version> [--config job.json]."""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

from pydantic import ValidationError

from invisible_engine import ENGINE_VERSION
from invisible_engine.contracts import GeneratorJob, MediaQaJob
from invisible_engine.generate import run_generate
from invisible_engine.io.jsonio import write_model
from invisible_engine.media.qa import run_media_qa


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


def main(argv: list[str] | None = None) -> int:
    args = _parser().parse_args(argv)
    if args.command == "version":
        print(ENGINE_VERSION)
        return 0

    config: Path = args.config
    try:
        data = json.loads(config.read_text(encoding="utf-8"))
        if args.command == "generate":
            job = GeneratorJob.model_validate(data)
            result = run_generate(job, data)
            print(
                f"generated {result.job_id}: {result.motion.frames} frames, "
                f"{result.motion.objects} objects, {result.event_count} events, "
                f"loop closure {result.loop_closure_error:.2e}"
            )
        else:
            qa_job = MediaQaJob.model_validate(data)
            qa_result = run_media_qa(qa_job)
            write_model(Path(qa_job.output_path), qa_result)
            statuses = [check.status for check in qa_result.checks]
            print(
                f"qa {qa_result.job_id}: {statuses.count('pass')} pass, "
                f"{statuses.count('warn')} warn, {statuses.count('fail')} fail"
            )
    except (OSError, json.JSONDecodeError, ValidationError) as error:
        print(f"{config}: {error}", file=sys.stderr)
        return 2
    return 0
