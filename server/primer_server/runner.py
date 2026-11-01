"""Runs Python with the same harness the app uses in the browser, so the verify step
and live grading agree. Generated code is untrusted: it runs in a separate, isolated
interpreter with a time limit, a memory cap, an empty environment and, when the
service runs as root, an unprivileged user."""

from __future__ import annotations

import json
import os
import subprocess
import sys
import tempfile
from pathlib import Path

HARNESS = Path(os.environ.get("PRIMER_HARNESS", Path(__file__).resolve().parents[2] / "public" / "py-harness.py"))
TIMEOUT_S = 5
# The interpreter and scratch folder must be reachable by the unprivileged user.
PYTHON = os.environ.get("PRIMER_RUNNER_PYTHON", sys.executable)
RUN_DIR = os.environ.get("PRIMER_RUN_DIR") or None

_BOOT = r"""
import json, sys
try:
    import resource
    resource.setrlimit(resource.RLIMIT_AS, (512 * 1024 * 1024, 512 * 1024 * 1024))
except Exception:
    pass
payload = json.loads(sys.stdin.read())
ns = {}
exec(payload["harness"], ns)
sys.stdout.write(ns["_primer_run"](payload["code"], payload["tests"]))
"""


NOBODY = 65534


def _drop_privileges() -> None:
    # In a container the service may run as root (hosting disks are root-owned).
    # Generated code never does: it runs as an unprivileged user.
    os.setgroups([])
    os.setgid(NOBODY)
    os.setuid(NOBODY)


def run(code: str, tests: dict | None = None) -> dict:
    payload = json.dumps({"harness": HARNESS.read_text(), "code": code, "tests": json.dumps(tests) if tests else ""})
    as_root = hasattr(os, "geteuid") and os.geteuid() == 0
    with tempfile.TemporaryDirectory(dir=RUN_DIR) as cwd:
        if as_root:
            os.chmod(cwd, 0o777)
        try:
            proc = subprocess.run(
                [PYTHON, "-I", "-c", _BOOT],
                input=payload,
                capture_output=True,
                text=True,
                timeout=TIMEOUT_S,
                cwd=cwd,
                env={"PATH": "/usr/bin:/bin"},
                preexec_fn=_drop_privileges if as_root else None,
            )
        except subprocess.TimeoutExpired:
            return {"stdout": "", "error": {"type": "Timeout", "message": "ran longer than 5 seconds", "line": None}, "tests": {"failures": ["timed out"]} if tests else None}
    try:
        return json.loads(proc.stdout)
    except json.JSONDecodeError:
        return {"stdout": "", "error": {"type": "RunnerError", "message": proc.stderr[-300:], "line": None}, "tests": {"failures": ["runner error"]} if tests else None}


def norm(text: str) -> str:
    lines = [l.rstrip() for l in str(text).replace("\r\n", "\n").split("\n")]
    while lines and lines[-1] == "":
        lines.pop()
    return "\n".join(lines)
