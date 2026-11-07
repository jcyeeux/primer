"""The generation pipeline: outline -> draft -> verify -> repair -> ground -> save.
A small plan/act/check/repair loop. Subject-agnostic: only module guidance and
verifiers change per subject."""

from __future__ import annotations

import json
from typing import Callable, Protocol

from . import schema
from .modules import MODULES, guidance
from .modules import python as py_module

MAX_REPAIRS = 2


class Provider(Protocol):
    cost_usd: float

    def complete_json(self, *, task: str, instructions: str, materials: str, prompt: str, schema: dict) -> dict: ...


INSTRUCTIONS = """You write lessons for Primer, a learning app that teaches a self-directed adult from their own course materials.
The learner is a working professional with no background in the subject. They study in 5-15 minute bursts, mostly on a phone.

Content rules
- Teach only what the materials teach. Never invent facts. If you add context beyond the materials, keep it minimal.
- Plain language first, then the technical term. Define every term the first time it appears.
- One idea per screen. Build only on earlier lessons and earlier screens.
- Analogies are welcome; when you use one, say in the caveat where it breaks down.
- Never silently "correct" the materials. Report conflicts or outdated content in the outline instead.
- Write in the language of the materials.
- Markup in text fields: **bold** for a new term, `backticks` for code. No other markdown, no headings.

The course materials follow, each chunk tagged with a ref. Cite refs exactly as written."""


def propose_outline(provider: Provider, materials: str, has_code: bool, session_id: str, known: list[dict] | None = None, course_title: str = "") -> dict:
    known = known or []
    continuing = ""
    if known:
        names = ", ".join(k["name"] for k in known)
        continuing = f"""
This session continues the course "{course_title}". The learner already learned: {names}.
Don't re-teach those. Build on them, and when one comes up again, use its exact name.
"""
    prompt = f"""Propose an outline for one study session from these materials.
{continuing}
- 3 to 6 lessons, each finishable in under 15 minutes, in a sensible teaching order.
- Then one final lesson with kind "project": a mini project that combines the session's lessons into one small, real result.
- The session "summary" is one short, plain sentence (e.g. "Learn to clean and summarise data with Python.").
- summary: leave it empty for every lesson except the project. For the project, write one short sentence starting with a verb, e.g. "Create a program to analyse sales data using Python."
- Each lesson has 1 to 4 concepts, each with a one-sentence plain-language definition.
- source_refs: the refs each lesson draws from.
- modules: pick from {list(MODULES)}. Always include "core". Include "python" only if the materials teach or use Python code{" (they appear to contain code)" if has_code else ""}.
- prerequisites: what the materials assume the learner already knows.
- conflicts: errors, contradictions or outdated APIs you notice in the materials. Empty if none."""
    raw = provider.complete_json(task="outline", instructions=INSTRUCTIONS, materials=materials, prompt=prompt, schema=schema.OUTLINE)
    out = schema.outline_to_app(raw, session_id, known)
    out["modules"] = ["core"] + [m for m in out["modules"] if m in MODULES and m != "core"]
    return out


def _draft_prompt(outline: dict, lesson: dict, modules: list[str]) -> str:
    idx = outline["lessons"].index(lesson)
    earlier = list(outline.get("knownConcepts", [])) + [c["name"] for l in outline["lessons"][:idx] for c in l["concepts"]]
    concepts = "\n".join(f'- {c["name"]}: {c["definition"]}' for c in lesson["concepts"])
    project = (
        "This is the session's mini project: mostly production exercises that build one small result step by step, each step building on the last."
        if lesson["kind"] == "project"
        else "Exercises go from recognition (tap, reorder, predict, choose) to production (write it yourself)."
    )
    about = f" ({lesson['summary']})" if lesson["summary"] else ""
    return f"""Write the lesson "{lesson['title']}"{about}.

Concepts to teach (use these exact names in each screen's "concept"):
{concepts}

Already taught in earlier lessons and sessions (build on these, don't re-teach them): {", ".join(earlier) or "nothing yet"}
Draw from these refs: {", ".join(lesson["sourceRefs"]) or "any relevant part"}

Structure
- 6 to 12 screens. Start with a concept screen.
- A concept screen (2-4 sentences, at most one tiny example in "code") is always followed by at least one exercise. Never two concept screens in a row.
- Every concept gets at least one exercise. {project}
- Give each exercise a difficulty from 1 to 3, a hint that nudges without giving the answer, an explanation of why the answer is right, and the source_ref it's based on.
- For concept screens leave module, exercise_type, prompt, hint, explanation and data_json empty. For exercises leave title, body, code and caveat empty.
- "code" on a concept screen must be runnable as-is{" Python" if "python" in modules else ""}, or empty.

Available modules: {modules}. Use only these.

{guidance(modules)}"""


def verify_lesson(screens: list[dict], modules: list[str]) -> dict[int, list[str]]:
    """Problems per screen index (plus -1 for lesson-level problems)."""
    problems: dict[int, list[str]] = {}
    add = lambda i, p: problems.setdefault(i, []).append(p)  # noqa: E731
    if not screens:
        add(-1, "the lesson has no screens")
        return problems
    if screens[0]["type"] != "concept":
        add(-1, "the lesson must start with a concept screen")
    for i, s in enumerate(screens):
        if s["type"] == "concept":
            if i + 1 < len(screens) and screens[i + 1]["type"] == "concept":
                add(i, "two concept screens in a row; put an exercise between them")
            if not s["body"].strip():
                add(i, "concept screen has no body")
            if s.get("code") and "python" in modules:
                for p in py_module.verify_example(s["code"]):
                    add(i, p)
            continue
        mod = MODULES.get(s["module"])
        if not mod:
            add(i, f'unknown module "{s["module"]}"')
            continue
        for f in ("prompt", "hint", "explanation"):
            if not str(s.get(f, "")).strip():
                add(i, f"missing {f}")
        shape = mod.validate(s["exerciseType"], s["data"]) if isinstance(s["data"], dict) else ["data_json must be a JSON object"]
        for p in shape:
            add(i, p)
        if not shape:
            for p in mod.verify(s):
                add(i, p)
    return problems


def _repair_prompt(lesson: dict, screens: list[dict], problems: dict[int, list[str]]) -> str:
    listed = []
    for i, ps in sorted(problems.items()):
        where = "Lesson" if i < 0 else f"Screen {i + 1}"
        listed += [f"- {where}: {p}" for p in ps]
    draft = json.dumps(schema.app_to_draft(screens, lesson["concepts"]), ensure_ascii=False)
    return f"""The draft of "{lesson['title']}" failed verification. The checks ran the code for real, so trust them over the draft.

Problems:
{chr(10).join(listed)}

Return the whole lesson again with these problems fixed. Keep everything that already works unchanged.

Draft:
{draft}"""


def ground(provider: Provider, materials: str, screens: list[dict]) -> tuple[list[dict], list[str]]:
    """Grounding check: concept screens not supported by the materials are labelled
    "Extra context"; core-pack exercises whose answer isn't supported are dropped."""
    items = []
    for i, s in enumerate(screens):
        if s["type"] == "concept":
            items.append(f"[{i}] CONCEPT: {s.get('title', '')}. {s['body']}")
        elif s["module"] == "core" and s["exerciseType"] in ("choice", "scenario", "fill", "flashcard"):
            items.append(f"[{i}] QUESTION: {s['prompt']} ANSWER: {_core_answer(s)}")
    if not items:
        return screens, []
    prompt = (
        "For each numbered item, decide whether the course materials support it. A concept is supported if its claims match the materials. "
        "A question is supported if the materials back up the stated answer. Simple everyday analogies count as supported. "
        "Return one entry per item, using its number as index.\n\n" + "\n".join(items)
    )
    raw = provider.complete_json(task="ground", instructions=INSTRUCTIONS, materials=materials, prompt=prompt, schema=schema.GROUNDING)
    log, drop = [], set()
    for r in raw["items"]:
        i = r["index"]
        if r["supported"] or not 0 <= i < len(screens):
            continue
        if screens[i]["type"] == "concept":
            screens[i]["extraContext"] = True
            log.append(f"{screens[i]['id']}: labelled Extra context ({r['note']})")
        else:
            drop.add(i)
            log.append(f"{screens[i]['id']}: dropped, answer not supported by the materials ({r['note']})")
    return [s for i, s in enumerate(screens) if i not in drop], log


def _core_answer(s: dict) -> str:
    d = s["data"]
    if "options" in d:
        return d["options"][d["answer"]]["text"]
    if "answers" in d:
        return "; ".join(a[0] for a in d["answers"])
    return d.get("back", "")


def tidy(screens: list[dict]) -> tuple[list[dict], list[str]]:
    """Dedupes near-identical exercises and restores the concept/exercise rhythm after drops."""
    log, seen, out = [], set(), []
    for s in screens:
        if s["type"] == "exercise":
            key = (s["conceptId"], s["exerciseType"], json.dumps(s["data"], sort_keys=True).lower())
            if key in seen:
                log.append(f"{s['id']}: dropped as a duplicate")
                continue
            seen.add(key)
        out.append(s)
    i = 0
    while i < len(out):
        nxt = out[i + 1] if i + 1 < len(out) else None
        if out[i]["type"] == "concept" and (nxt is None or nxt["type"] == "concept"):
            # A concept with no exercise after it (its exercise was dropped): fold it out.
            log.append(f"{out[i]['id']}: removed, its exercise didn't pass verification")
            out.pop(i)
            continue
        i += 1
    return out, log


def draft_lesson(provider: Provider, materials: str, outline: dict, lesson: dict, modules: list[str], log: Callable[[str], None]) -> list[dict]:
    raw = provider.complete_json(task="draft", instructions=INSTRUCTIONS, materials=materials, prompt=_draft_prompt(outline, lesson, modules), schema=schema.LESSON)
    screens, shape = schema.lesson_to_app(raw, lesson, modules)
    for attempt in range(MAX_REPAIRS + 1):
        problems = verify_lesson(screens, modules)
        if shape:
            problems.setdefault(-1, []).extend(shape)
        if not problems:
            break
        count = sum(len(p) for p in problems.values())
        if attempt == MAX_REPAIRS:
            bad = {i for i in problems if i >= 0}
            for i in sorted(bad):
                log(f"{screens[i]['id']}: dropped after {MAX_REPAIRS} repairs ({'; '.join(problems[i])})")
            screens = [s for i, s in enumerate(screens) if i not in bad]
            break
        log(f"{lesson['id']}: {count} problem{'s' if count != 1 else ''} found, repairing (attempt {attempt + 1})")
        raw = provider.complete_json(task="draft", instructions=INSTRUCTIONS, materials=materials, prompt=_repair_prompt(lesson, screens, problems), schema=schema.LESSON)
        screens, shape = schema.lesson_to_app(raw, lesson, modules)
    screens, glog = ground(provider, materials, screens)
    for line in glog:
        log(line)
    screens, tlog = tidy(screens)
    for line in tlog:
        log(line)
    return screens


def assemble(outline: dict, lessons: dict[str, list[dict]], source_files: list[str], version: int) -> dict:
    """The session file the app imports (same shape as src/content/*.json sessions)."""
    concepts, out_lessons = [], []
    for l in outline["lessons"]:
        screens = lessons.get(l["id"]) or []
        if not screens:
            continue
        used = {s["conceptId"] for s in screens}
        for c in l["concepts"]:
            if c["id"] in used:
                concepts.append({"id": c["id"], "name": c["name"], "definition": c["definition"], "firstTaughtIn": l["id"]})
        out_lessons.append({"id": l["id"], "title": l["title"], "summary": l["summary"], "kind": l["kind"], "conceptIds": [c["id"] for c in l["concepts"] if c["id"] in used], "screens": screens})
    return {
        "id": outline["sessionId"],
        "title": outline["title"],
        "summary": outline["summary"],
        "sourceFiles": source_files,
        "version": version,
        "modules": outline["modules"],
        "concepts": concepts,
        "lessons": out_lessons,
    }
