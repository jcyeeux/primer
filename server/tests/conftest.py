import json
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

OUTLINE = {
    "title": "Week 1 · Lists",
    "summary": "Keeping values in order.",
    "language": "English",
    "modules": ["core", "python"],
    "prerequisites": ["variables"],
    "conflicts": [],
    "lessons": [
        {"title": "Lists", "summary": "Many values in one place.", "kind": "lesson", "source_refs": ["notes.md §1 Lists"], "concepts": [{"name": "List", "definition": "Values in order inside [ ]."}]},
        {"title": "Mini project", "summary": "A shopping list.", "kind": "project", "source_refs": ["notes.md §1 Lists"], "concepts": [{"name": "Shopping list", "definition": "A list you add items to."}]},
    ],
}


def ex(concept, module, etype, data, prompt="Do it.", difficulty=1):
    return {"type": "exercise", "concept": concept, "title": "", "body": "", "code": "", "caveat": "", "module": module, "exercise_type": etype,
            "difficulty": difficulty, "prompt": prompt, "hint": "Think.", "explanation": "Because.", "data_json": json.dumps(data), "source_ref": "notes.md §1 Lists"}


def concept(name, body, code=""):
    return {"type": "concept", "concept": name, "title": name, "body": body, "code": code, "caveat": "", "module": "", "exercise_type": "",
            "difficulty": 1, "prompt": "", "hint": "", "explanation": "", "data_json": "", "source_ref": "notes.md §1 Lists"}


PREDICT_WRONG = ex("List", "python", "predict", {"code": "x = [1, 2]\nprint(len(x))", "options": [{"text": "3", "why": "w"}, {"text": "2", "why": "w"}], "answer": 0})
PREDICT_RIGHT = ex("List", "python", "predict", {"code": "x = [1, 2]\nprint(len(x))", "options": [{"text": "3", "why": "w"}, {"text": "2", "why": "w"}], "answer": 1})
CHOICE = ex("List", "core", "choice", {"options": [{"text": "Square brackets", "why": "Yes."}, {"text": "Curly braces", "why": "Those are dicts."}], "answer": 0}, "How do you write a list?")

LESSON_BAD = {"screens": [concept("List", "A **list** keeps values in order.", "items = [1, 2]\nprint(items)"), PREDICT_WRONG, CHOICE]}
LESSON_FIXED = {"screens": [concept("List", "A **list** keeps values in order.", "items = [1, 2]\nprint(items)"), PREDICT_RIGHT, CHOICE]}
PROJECT = {"screens": [
    concept("Shopping list", "Build a list step by step."),
    ex("Shopping list", "python", "write", {"starter": "", "solution": 'items = []\nitems.append("tea")\nprint(items)', "tests": {"stdout": "['tea']", "requirements": [{"code": "items == ['tea']", "message": "Store the list in a variable called items"}]}}),
]}


class FakeProvider:
    """Plays back canned responses per task and records every prompt."""

    def __init__(self, drafts):
        self.drafts = list(drafts)
        self.calls = []
        self.cost_usd = 0.0

    def complete_json(self, *, task, instructions, materials, prompt, schema):
        self.calls.append((task, prompt))
        self.cost_usd += 0.01
        if task == "outline":
            return OUTLINE
        if task == "ground":
            return {"items": []}
        return self.drafts.pop(0)


@pytest.fixture
def data_dir(tmp_path, monkeypatch):
    from primer_server import jobs

    monkeypatch.setattr(jobs, "DATA", tmp_path)
    return tmp_path
