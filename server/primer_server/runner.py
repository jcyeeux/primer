"""Runs Python with the same harness the app uses in the browser, so the verify step
and live grading agree. Generated code is untrusted: it runs in a separate, isolated
interpreter with a time limit, a memory cap and an empty environment."""

from __future__ import annotations

import json
import os
import subprocess
import sys
import tempfile
from pathlib import Path

HARNESS = Path(os.environ.get("PRIMER_HARNESS", Path(__file__).resolve().parents[2] / "public" / "py-harness.py"))
TIMEOUT_S = 5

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


def run(code: str, tests: dict | None = None) -> dict:
    payload = json.dumps({"harness": HARNESS.read_text(), "code": code, "tests": json.dumps(tests) if tests else ""})
    with tempfile.TemporaryDirectory() as cwd:
        try:
            proc = subprocess.run(
                [sys.executable, "-I", "-c", _BOOT],
                input=payload,
                capture_output=True,
                text=True,
                timeout=TIMEOUT_S,
                cwd=cwd,
                env={"PATH": "/usr/bin:/bin"},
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
