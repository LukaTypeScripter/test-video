"""Fallback for machines where uv's own downloads stall: fetch the locked wheels with curl.

Reads engine/uv.lock, picks for every locked package the wheel that installs on this machine
(CPython 3.15, 64-bit Windows), downloads it with curl, and checks its SHA-256 against the lock.
Also fetches the uv_build wheel the editable project install needs. Then install offline with:

    uv pip install --no-index --find-links <wheel dir> -r <requirements> -e engine

Run with the engine's managed Python and -I (standard library only):

    python -I scripts/setup/fetch_wheels.py <uv.lock> <wheel dir> <curl> [uv_build version]
"""

from __future__ import annotations

import hashlib
import json
import subprocess
import sys
import tomllib
from pathlib import Path

PYTHON_TAGS = ("cp315", "py315", "py3", "py2.py3")
ABI_TAGS = ("cp315", "abi3", "none")
PLATFORM_TAGS = ("win_amd64", "any")


def compatible(filename: str) -> int | None:
    """Preference rank for a wheel on this machine (lower is better), or None if it cannot install."""
    parts = filename[: -len(".whl")].split("-")
    if len(parts) < 5:
        return None
    python, abi, platform = parts[-3], parts[-2], parts[-1]
    pythons = python.split(".")
    abis = abi.split(".")
    platforms = platform.split(".")
    if not any(p in PLATFORM_TAGS for p in platforms):
        return None
    if "abi3" in abis:
        # abi3 wheels built for CPython 3.N install on any later CPython
        if not any(p.startswith("cp3") and int(p[3:]) <= 15 for p in pythons if p[3:].isdigit()):
            return None
        rank = 1
    elif any(a in ("cp315",) for a in abis):
        if "cp315" not in pythons:
            return None
        rank = 0
    elif "none" in abis:
        if not any(p in PYTHON_TAGS for p in pythons):
            return None
        rank = 2 if "win_amd64" in platforms else 3
    else:
        return None
    return rank


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as f:
        for block in iter(lambda: f.read(1 << 20), b""):
            digest.update(block)
    return digest.hexdigest()


def download(curl: str, url: str, target: Path, expected: str) -> str:
    if target.exists() and sha256(target) == expected:
        return "cached"
    partial = target.with_suffix(".part")
    result = subprocess.run(
        [curl, "-sS", "-L", "--fail", "--retry", "3", "--max-time", "600", "-o", str(partial), url],
        check=False,
        capture_output=True,
        text=True,
    )
    if result.returncode != 0:
        raise RuntimeError(f"curl failed for {url}: {result.stderr.strip()}")
    actual = sha256(partial)
    if actual != expected:
        partial.unlink()
        raise RuntimeError(f"hash mismatch for {target.name}: {actual} != {expected}")
    partial.replace(target)
    return "downloaded"


def uv_build_wheel(curl: str, version: str) -> tuple[str, str, str]:
    """Finds the uv_build wheel for this machine through PyPI's JSON simple API."""
    result = subprocess.run(
        [curl, "-sS", "--fail", "-H", "Accept: application/vnd.pypi.simple.v1+json",
         "https://pypi.org/simple/uv-build/"],
        check=True,
        capture_output=True,
        text=True,
    )
    files = json.loads(result.stdout)["files"]
    wanted = f"uv_build-{version}-"
    ranked = sorted(
        (rank, f["filename"], f["url"], f["hashes"]["sha256"])
        for f in files
        if f["filename"].startswith(wanted) and f["filename"].endswith(".whl")
        and (rank := compatible(f["filename"])) is not None
    )
    if not ranked:
        raise RuntimeError(f"no uv_build {version} wheel for this machine")
    _, name, url, digest = ranked[0]
    return name, url, digest


def main() -> int:
    lock_path, out_dir, curl = Path(sys.argv[1]), Path(sys.argv[2]), sys.argv[3]
    uv_build_version = sys.argv[4] if len(sys.argv) > 4 else None
    out_dir.mkdir(parents=True, exist_ok=True)
    lock = tomllib.loads(lock_path.read_text(encoding="utf-8"))

    skipped: list[str] = []
    count = 0
    for package in lock["package"]:
        name, version = package["name"], package.get("version", "?")
        if "editable" in package.get("source", {}) or "virtual" in package.get("source", {}):
            continue
        choices = sorted(
            (rank, wheel["url"], wheel["hash"])
            for wheel in package.get("wheels", [])
            if (rank := compatible(wheel["url"].rsplit("/", 1)[-1])) is not None
        )
        if not choices:
            skipped.append(f"{name}=={version}")
            continue
        _, url, digest = choices[0]
        algorithm, _, expected = digest.partition(":")
        if algorithm != "sha256":
            raise RuntimeError(f"{name}: unsupported hash {algorithm}")
        filename = url.rsplit("/", 1)[-1]
        status = download(curl, url, out_dir / filename, expected)
        count += 1
        print(f"{status:10} {filename}", flush=True)

    if uv_build_version:
        filename, url, expected = uv_build_wheel(curl, uv_build_version)
        print(f"{download(curl, url, out_dir / filename, expected):10} {filename}", flush=True)
        count += 1

    print(f"{count} wheels verified in {out_dir}", flush=True)
    if skipped:
        print("no Windows wheel (fine if only needed on other platforms): " + ", ".join(skipped))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
