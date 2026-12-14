"""Cache keys: the same configuration and engine version always give the same hash."""

from __future__ import annotations

import hashlib
import json
from typing import Any

from invisible_engine import ENGINE_VERSION

# Fields that name or place a job but do not change what it produces.
_IGNORED_FIELDS = frozenset({"jobId", "outputDir"})


def config_hash(job_json: dict[str, Any]) -> str:
    relevant = {key: value for key, value in job_json.items() if key not in _IGNORED_FIELDS}
    canonical = json.dumps(
        {"engineVersion": ENGINE_VERSION, "job": relevant},
        sort_keys=True,
        separators=(",", ":"),
        ensure_ascii=True,
    )
    return hashlib.sha256(canonical.encode("ascii")).hexdigest()
