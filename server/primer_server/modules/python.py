"""Python module: real code, verified by running it. Every answer key is produced
or confirmed by execution, never trusted from the draft."""

import re
import sys

from .. import runner

ID = "python"
NAME = "Python"
VERSION = 1

GUIDANCE = """Exercise types and their data_json shapes. Order them from recognition to production within a lesson:
- "tap-fill": {"code": "code with ___ for each slot", "tokens": ["bank of unique tokens incl. 2-3 distractors"], "answer": ["right token for each slot"]}
- "reorder": {"lines": ["line 1", "line 2", ...]}  (in the correct order; keep indentation inside each line)
- "predict": {"code": "short program", "options": [{"text": "exact printed output", "why": "..."}], "answer": <index>}
  The right option must be exactly what the code prints. It will be checked by running it.
- "fix-bug": {"starter": "code with one realistic beginner bug", "solution": "fixed code", "tests": {"stdout": "exact expected output", "requirements": [{"code": "python expression", "message": "instruction shown to the learner"}]}}
- "write": {"starter": "optional scaffold, may be empty", "solution": "model answer", "tests": {...same as fix-bug}}
The learner sees a "To pass" checklist before answering: the expected output, plus each requirement's message. Only these count.
- Every fix-bug and write exercise must have "stdout".
- Add a requirement only when the exercise is meant to practise a specific method or name. Write its message as a short instruction ("Convert price with float()", "Store the list in a variable called skills"). The code is evaluated after the learner's code. To check the method, use uses("float"), which is True when the code calls float(...) or x.float(...). Check final values with plain expressions, e.g. price == 19.5.
- Don't add checks the learner can't see. If any approach that prints the right output is fine, use no requirements.
- A fix-bug starter must print the wrong output, or fail a requirement, or stop with an error. Every solution must pass all its tests.
Use only the Python standard library. Never use input(), files, the network, or real LLM/API calls:
when the materials call an API, show a recorded sample response in a variable and say it's a sample."""

STDLIB = set(sys.stdlib_module_names)


def validate(etype: str, d: dict) -> list[str]:
    if etype == "tap-fill":
        slots = str(d.get("code", "")).count("___")
        p = []
        if not slots:
            p.append("code has no ___ slots")
        tokens, answer = d.get("tokens") or [], d.get("answer") or []
        if len(answer) != slots:
            p.append("needs one answer token per slot")
        if any(a not in tokens for a in answer):
            p.append("every answer token must be in tokens")
        if len(set(tokens)) != len(tokens):
            p.append("tokens must be unique")
        return p
    if etype == "reorder":
        return [] if isinstance(d.get("lines"), list) and len(d["lines"]) >= 2 else ["needs at least two lines"]
    if etype == "predict":
        if not d.get("code"):
            return ["needs code"]
        from .core import validate as core_validate

        return core_validate("choice", d)
    if etype in ("fix-bug", "write"):
        p = []
        if not isinstance(d.get("solution"), str) or not d["solution"].strip():
            p.append("needs a solution")
        if etype == "fix-bug" and not str(d.get("starter", "")).strip():
            p.append("needs starter code containing the bug")
        tests = d.get("tests") or {}
        if tests.get("stdout") is None:
            p.append('needs tests.stdout: the exact expected output (output is how answers are judged)')
        if any(not r.get("code") or not r.get("message") for r in tests.get("requirements") or []):
            p.append("every requirement needs code and a message")
        if tests.get("asserts"):
            p.append('use "requirements" (shown to the learner) instead of hidden "asserts"')
        return p
    return [f'unknown exercise type "{etype}" for the python module']


def _imports(code: str) -> set[str]:
    return set(re.findall(r"^\s*(?:import|from)\s+([A-Za-z_]\w*)", code, re.M))


def check_runnable(code: str) -> list[str]:
    p = []
    bad = sorted(m for m in _imports(code) if m not in STDLIB)
    if bad:
        p.append(f"imports {', '.join(bad)}, which won't run in the browser; use the standard library or show it as read-only")
    if re.search(r"\binput\s*\(", code):
        p.append("uses input(), which can't run here; put the value in a variable instead")
    return p


def verify(screen: dict) -> list[str]:
    t, d = screen["exerciseType"], screen["data"]
    if t == "predict":
        p = check_runnable(d["code"])
        r = runner.run(d["code"])
        if r["error"]:
            return p + [f"the code fails with {r['error']['type']}: {r['error']['message']}"]
        out = runner.norm(r["stdout"])
        key = runner.norm(d["options"][d["answer"]]["text"])
        if key != out:
            p.append(f'answer key says "{key}" but the code actually prints "{out}"')
        for i, o in enumerate(d["options"]):
            if i != d["answer"] and runner.norm(o["text"]) == out:
                p.append(f"wrong option {i} is also exactly the real output")
        return p
    if t in ("write", "fix-bug"):
        p = check_runnable(d["solution"])
        good = runner.run(d["solution"], d["tests"])
        if good["tests"]["failures"]:
            err = f" ({good['error']['type']}: {good['error']['message']})" if good["error"] else ""
            p.append(f"the solution fails its own tests: {'; '.join(good['tests']['failures'])}{err}")
        starter = d.get("starter") or ""
        if t == "fix-bug" or starter.strip():
            r = runner.run(starter, d["tests"])
            # Learners are judged on output and stated requirements only, so the starter must miss one.
            missed = r["error"] or r["tests"]["stdoutOk"] is False or any(not q["ok"] for q in r["tests"]["requirements"])
            if not missed:
                p.append("the starter code already meets every pass criterion, so there is nothing to do")
        return p
    if t == "tap-fill":
        it = iter(d["answer"])
        code = re.sub("___", lambda _: next(it), d["code"])
        r = runner.run(code)
        return check_runnable(code) + ([f"the filled-in code fails with {r['error']['type']}: {r['error']['message']}"] if r["error"] else [])
    if t == "reorder":
        code = "\n".join(d["lines"])
        r = runner.run(code)
        return check_runnable(code) + ([f"the lines in order fail with {r['error']['type']}"] if r["error"] else [])
    return []


def verify_example(code: str) -> list[str]:
    """Concept-screen examples must run too (or be marked read-only by removing them)."""
    p = check_runnable(code)
    r = runner.run(code)
    if r["error"]:
        p.append(f"the example code fails with {r['error']['type']}: {r['error']['message']}")
    return p
