"""Reads and writes contract documents. Field names on disk are the contract's camelCase aliases."""

from __future__ import annotations

import os
from pathlib import Path

from pydantic import BaseModel


def read_model[M: BaseModel](path: Path, model: type[M]) -> M:
    return model.model_validate_json(path.read_bytes())


def write_model(path: Path, document: BaseModel) -> None:
    """Writes atomically (temporary file, then rename) so readers never see half a document."""
    path.parent.mkdir(parents=True, exist_ok=True)
    text = document.model_dump_json(by_alias=True, indent=2) + "\n"
    temporary = path.with_name(f".{path.name}.{os.getpid()}.tmp")
    temporary.write_text(text, encoding="utf-8", newline="\n")
    temporary.replace(path)
