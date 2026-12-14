"""The same fixtures are validated by Zod in tests/contracts.test.ts, so both sides must agree."""

from __future__ import annotations

import re

import pytest
from conftest import FIXTURES, load_fixture
from pydantic import BaseModel, ValidationError

from invisible_engine.contracts import GeneratorJob, MediaQaJob

MODELS: dict[str, type[BaseModel]] = {
    "generator-job": GeneratorJob,
    "media-qa-job": MediaQaJob,
}
NAMES = sorted(p.name for p in FIXTURES.glob("*.json"))


@pytest.mark.parametrize("name", NAMES)
def test_fixture(name: str) -> None:
    match = re.fullmatch(r"(.+?)\.(valid|invalid-[a-z-]+)\.json", name)
    assert match is not None
    model = MODELS[match.group(1)]
    data = load_fixture(name)
    if match.group(2) == "valid":
        model.model_validate(data)
    else:
        with pytest.raises(ValidationError):
            model.model_validate(data)


def test_round_trip_keeps_camel_case() -> None:
    data = load_fixture("media-qa-job.valid.json")
    job = MediaQaJob.model_validate(data)
    assert job.model_dump(mode="json", by_alias=True) == data
