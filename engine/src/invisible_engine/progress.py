"""Stage lines on stderr, timed from when the engine's command line was loaded.

The orchestrator streams stderr into the job log as it arrives, so a slow run shows where the time
went: before the first line is interpreter start-up and imports, after it is the work itself.
"""

from __future__ import annotations

import sys
import time

_START = time.perf_counter()


def stage(message: str) -> None:
    print(f"[{time.perf_counter() - _START:7.1f} s] {message}", file=sys.stderr, flush=True)
