"""Output schemas for the model, kept flat so every field is required and strict.
Module-specific exercise data travels as a JSON string (data_json) and is checked
by that module's validator, so new modules never change these schemas."""

from __future__ import annotations

import json
import re

STR = {"type": "string"}


def _obj(props: dict) -> dict:
    return {"type": "object", "properties": props, "required": list(props), "additionalProperties": False}


OUTLINE = _obj(
    {
        "title": STR,
        "summary": STR,
        "language": {"type": "string", "description": "Language of the materials, e.g. English"},
        "modules": {"type": "array", "items": STR},
        "prerequisites": {"type": "array", "items": STR},
        "conflicts": {"type": "array", "items": STR},
        "lessons": {
            "type": "array",
            "items": _obj(
                {
                    "title": STR,
                    "summary": STR,
                    "kind": {"type": "string", "enum": ["lesson", "project"]},
                    "source_refs": {"type": "array", "items": STR},
                    "concepts": {"type": "array", "items": _obj({"name": STR, "definition": STR})},
                }
            ),
        },
    }
)

LESSON = _obj(
    {
        "screens": {
            "type": "array",
            "items": _obj(
                {
                    "type": {"type": "string", "enum": ["concept", "exercise"]},
                    "concept": {"type": "string", "description": "Exact name of one of this lesson's concepts"},
                    "title": STR,
                    "body": STR,
                    "code": STR,
                    "caveat": STR,
                    "module": STR,
                    "exercise_type": STR,
                    "difficulty": {"type": "integer", "enum": [1, 2, 3]},
                    "prompt": STR,
                    "hint": STR,
                    "explanation": STR,
                    "data_json": STR,
                    "source_ref": STR,
                }
            ),
        }
    }
)

GROUNDING = _obj(
    {
        "items": {
            "type": "array",
            "items": _obj({"index": {"type": "integer"}, "supported": {"type": "boolean"}, "note": STR}),
        }
    }
)


def slug(text: str, n: int = 40) -> str:
    return re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")[:n] or "x"


def outline_to_app(raw: dict, session_id: str, known: list[dict] | None = None) -> dict:
    """Gives every lesson and concept a stable id. A concept the course already
    taught keeps its id, so the learner's mastery of it carries over."""
    known = known or []
    known_by_name = {k["name"].strip().lower(): k for k in known}
    lessons, seen = [], {k["id"] for k in known}
    for i, l in enumerate(raw["lessons"], start=1):
        lid = f"{session_id}-{'p' if l['kind'] == 'project' else 'l'}{i}"
        concepts = []
        for c in l["concepts"]:
            prior = known_by_name.get(c["name"].strip().lower())
            if prior:
                concepts.append({"id": prior["id"], "name": prior["name"], "definition": prior["definition"] or c["definition"]})
                continue
            cid = "c-" + slug(c["name"])
            while cid in seen:
                cid += "-2"
            seen.add(cid)
            concepts.append({"id": cid, "name": c["name"], "definition": c["definition"]})
        lessons.append({"id": lid, "title": l["title"], "summary": l["summary"], "kind": l["kind"], "sourceRefs": l["source_refs"], "concepts": concepts})
    return {
        "sessionId": session_id,
        "title": raw["title"],
        "summary": raw["summary"],
        "language": raw["language"],
        "modules": raw["modules"],
        "prerequisites": raw["prerequisites"],
        "conflicts": raw["conflicts"],
        "lessons": lessons,
        "knownConcepts": [k["name"] for k in known],
    }


def lesson_to_app(raw: dict, lesson: dict, modules: list[str]) -> tuple[list[dict], list[str]]:
    """Converts drafted screens to the app's schema. Returns (screens, problems)."""
    by_name = {c["name"].strip().lower(): c["id"] for c in lesson["concepts"]}
    screens, problems = [], []
    for i, s in enumerate(raw["screens"], start=1):
        sid = f"{lesson['id']}-{i}"
        cid = by_name.get(s["concept"].strip().lower())
        if not cid:
            problems.append(f'screen {i}: concept "{s["concept"]}" is not one of this lesson\'s concepts')
            cid = lesson["concepts"][0]["id"]
        if s["type"] == "concept":
            screen = {"id": sid, "type": "concept", "conceptId": cid, "title": s["title"], "body": s["body"]}
            if s["code"].strip():
                screen["code"] = s["code"]
            if s["caveat"].strip():
                screen["caveat"] = s["caveat"]
        else:
            try:
                data = json.loads(s["data_json"])
            except json.JSONDecodeError:
                problems.append(f"screen {i}: data_json is not valid JSON")
                data = {}
            if s["module"] not in modules:
                problems.append(f'screen {i}: module "{s["module"]}" is not enabled for this course (use one of {modules})')
            screen = {
                "id": sid,
                "type": "exercise",
                "module": s["module"],
                "moduleVersion": 1,
                "exerciseType": s["exercise_type"],
                "conceptId": cid,
                "difficulty": s["difficulty"],
                "prompt": s["prompt"],
                "hint": s["hint"],
                "explanation": s["explanation"],
                "data": data,
            }
        if s["source_ref"].strip():
            screen["sourceRef"] = s["source_ref"]
        screens.append(screen)
    return screens, problems


def app_to_draft(screens: list[dict], concepts: list[dict]) -> dict:
    """The inverse of lesson_to_app, so a repair request shows the model its own work."""
    names = {c["id"]: c["name"] for c in concepts}
    out = []
    for s in screens:
        ex = s["type"] == "exercise"
        out.append(
            {
                "type": s["type"],
                "concept": names.get(s["conceptId"], s["conceptId"]),
                "title": s.get("title", ""),
                "body": s.get("body", ""),
                "code": s.get("code", ""),
                "caveat": s.get("caveat", ""),
                "module": s.get("module", ""),
                "exercise_type": s.get("exerciseType", ""),
                "difficulty": s.get("difficulty", 1),
                "prompt": s.get("prompt", ""),
                "hint": s.get("hint", ""),
                "explanation": s.get("explanation", ""),
                "data_json": json.dumps(s["data"]) if ex else "",
                "source_ref": s.get("sourceRef", ""),
            }
        )
    return {"screens": out}
