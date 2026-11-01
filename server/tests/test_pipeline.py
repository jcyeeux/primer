import json

from conftest import LESSON_BAD, LESSON_FIXED, PROJECT, FakeProvider, ex, concept
from primer_server import extract, jobs, pipeline, runner
from primer_server.modules import python as py


def test_extract_markdown_and_notebook():
    md = extract.extract("notes.md", b"# Lists\nA list holds values.\n\n# Loops\nfor x in items: print(x)")
    assert [c.ref for c in md.chunks] == ["notes.md §1 Lists", "notes.md §2 Loops"]
    nb = {"cells": [{"cell_type": "markdown", "source": ["# Intro"]}, {"cell_type": "code", "source": "print(1)"}]}
    m = extract.extract("week1.ipynb", json.dumps(nb).encode())
    assert m.has_code and m.chunks[1].ref == "week1.ipynb cell 2"


def test_extract_rejects_slides_with_a_clear_message():
    try:
        extract.extract("deck.pptx", b"")
    except extract.ExtractError as e:
        assert "PDF" in str(e)
    else:
        raise AssertionError("expected ExtractError")


def test_runner_matches_app_harness():
    r = runner.run('print("hi")', {"stdout": "hi"})
    assert r["tests"]["failures"] == []
    r = runner.run("print(missing)")
    assert r["error"]["type"] == "NameError" and r["error"]["line"] == 1
    r = runner.run("while True:\n    pass")
    assert r["error"]["type"] == "Timeout"


def test_python_verifier_catches_wrong_key_and_bad_imports():
    screen = {"exerciseType": "predict", "data": json.loads(LESSON_BAD["screens"][1]["data_json"])}
    assert any("actually prints" in p for p in py.verify(screen))
    assert py.check_runnable("import numpy\nx = input()")


def test_fix_bug_starter_must_get_the_output_wrong():
    s = {"exerciseType": "fix-bug", "data": {"starter": 'print("ok")', "solution": 'print("ok")', "tests": {"stdout": "ok"}}}
    assert any("nothing to do" in p for p in py.verify(s))
    # Failing a hidden check isn't enough; failing a stated requirement is.
    s["data"]["starter"] = 'x = "1"\nprint("ok")'
    s["data"]["tests"]["asserts"] = [{"code": "isinstance(x, int)", "message": "x should be a number"}]
    assert any("nothing to do" in p for p in py.verify(s))
    s["data"]["tests"] = {"stdout": "ok", "requirements": [{"code": "uses('int')", "message": "Convert x with int()"}]}
    s["data"]["solution"] = 'x = int("1")\nprint("ok")'
    assert py.verify(s) == []


def test_stated_requirements_can_check_the_method():
    tests = {"stdout": "58.5", "requirements": [{"code": "uses('float')", "message": "Convert price with float()"}]}
    quotes_removed = runner.run("price = 19.5\nqty = 3\nprint(price * qty)", tests)["tests"]
    assert quotes_removed["stdoutOk"] is True and quotes_removed["requirements"] == [{"message": "Convert price with float()", "ok": False}]
    with_float = runner.run('price = float("19.5")\nprint(price * 3)', tests)["tests"]
    assert with_float["failures"] == []


def test_code_exercises_need_an_expected_output():
    assert any("stdout" in p for p in py.validate("write", {"solution": "x = 1", "tests": {"asserts": [{"code": "x == 1", "message": "m"}]}}))


def test_runner_reports_output_and_asserts_separately():
    r = runner.run('price = "19.5"\nprint(19.5 * 2)', {"stdout": "39.0", "asserts": [{"code": "isinstance(price, float)", "message": "use float()"}]})
    assert r["tests"]["requirements"] == []
    assert r["tests"]["stdoutOk"] is True and r["tests"]["assertFailures"] == ["use float()"]


def test_repair_loop_fixes_a_wrong_answer_key():
    provider = FakeProvider([LESSON_BAD, LESSON_FIXED])
    outline = pipeline.propose_outline(provider, "<source>x</source>", True, "s9")
    log = []
    screens = pipeline.draft_lesson(provider, "x", outline, outline["lessons"][0], ["core", "python"], log.append)
    assert [s["type"] for s in screens] == ["concept", "exercise", "exercise"]
    assert screens[1]["data"]["answer"] == 1
    repair_prompt = [p for t, p in provider.calls if t == "draft"][1]
    assert "actually prints" in repair_prompt
    assert any("repairing" in line for line in log)


def test_unfixable_exercise_is_dropped_and_rhythm_kept():
    provider = FakeProvider([LESSON_BAD] * 3)
    outline = pipeline.propose_outline(provider, "x", True, "s9")
    log = []
    screens = pipeline.draft_lesson(provider, "x", outline, outline["lessons"][0], ["core", "python"], log.append)
    assert all(s.get("exerciseType") != "predict" for s in screens)
    assert screens[0]["type"] == "concept" and screens[1]["type"] == "exercise"
    assert any("dropped after 2 repairs" in line for line in log)


def test_tidy_removes_concept_left_without_exercise():
    a = {"id": "a", "type": "concept"}
    b = {"id": "b", "type": "concept"}
    c = {"id": "c", "type": "exercise", "conceptId": "x", "exerciseType": "choice", "data": {}}
    out, _ = pipeline.tidy([a, b, c])
    assert [s["id"] for s in out] == ["b", "c"]


def test_grounding_labels_and_drops():
    class Grounder(FakeProvider):
        def complete_json(self, **kw):
            return {"items": [{"index": 0, "supported": False, "note": "not in notes"}, {"index": 1, "supported": False, "note": "wrong"}]}

    screens = [
        {"id": "c1", "type": "concept", "title": "T", "body": "B"},
        {"id": "e1", "type": "exercise", "module": "core", "exerciseType": "choice", "prompt": "P", "data": {"options": [{"text": "a", "why": ""}], "answer": 0}},
    ]
    out, log = pipeline.ground(Grounder([]), "x", screens)
    assert out[0]["extraContext"] is True and len(out) == 1 and len(log) == 2


def test_job_runs_saves_per_lesson_and_resumes(data_dir):
    mid = jobs.save_materials([extract.extract("notes.md", b"# Lists\nA list holds values in [ ].")])
    outline = pipeline.propose_outline(FakeProvider([]), "x", True, "s9")
    job = jobs.create_job(mid, outline, ["core", "python"])

    class Failing(FakeProvider):
        def complete_json(self, **kw):
            if kw["task"] == "draft" and not self.drafts:
                raise RuntimeError("network down")
            return super().complete_json(**kw)

    jobs.run_job(job["id"], lambda: Failing([LESSON_FIXED]))
    j = jobs.load_job(job["id"])
    assert j["status"] == "failed" and "network down" in j["error"]
    assert list(j["drafts"]) == ["s9-l1"]

    resumed = FakeProvider([PROJECT])
    jobs.run_job(job["id"], lambda: resumed)
    j = jobs.load_job(job["id"])
    assert j["status"] == "done"
    assert [t for t, _ in resumed.calls].count("draft") == 1  # first lesson was not redone
    session = j["session"]
    assert [l["kind"] for l in session["lessons"]] == ["lesson", "project"]
    assert {c["firstTaughtIn"] for c in session["concepts"]} == {"s9-l1", "s9-p2"}
    assert session["sourceFiles"] == ["notes.md"]


def test_continuing_a_course_reuses_known_concepts():
    provider = FakeProvider([])
    known = [{"id": "c-list", "name": "list", "definition": "Values in order."}, {"id": "c-print", "name": "print()", "definition": "Shows a value."}]
    outline = pipeline.propose_outline(provider, "x", True, "s9", known, "Generative & Agentic AI")
    prompt = provider.calls[0][1]
    assert "already learned: list, print()" in prompt and "Generative & Agentic AI" in prompt
    lesson = outline["lessons"][0]
    assert lesson["concepts"][0]["id"] == "c-list"  # "List" matched case-insensitively, mastery carries over
    assert outline["knownConcepts"] == ["list", "print()"]
    draft_prompt = pipeline._draft_prompt(outline, outline["lessons"][1], ["core", "python"])
    assert "list, print()" in draft_prompt


def test_extract_python_scripts():
    cells = b"# %% Load\nitems = [1, 2]\n\n# %% Show\nprint(items)\n"
    m = extract.extract("practice.py", cells)
    assert m.has_code and m.kind == "py"
    assert m.chunks[0].ref.startswith("practice.py lines 1-")
    assert "```python" in m.chunks[0].text and "print(items)" in extract.render([m])

    long = "\n".join(f"def f{i}():\n" + "\n".join(f"    x = {j}" for j in range(40)) for i in range(3)).encode()
    m = extract.extract("funcs.py", long)
    assert len(m.chunks) == 3
    assert m.chunks[1].ref == "funcs.py lines 42-82"


def test_uses_is_not_fooled_by_substrings():
    t = {"stdout": "ok", "requirements": [{"code": "uses('int')", "message": "Use int()"}]}
    assert runner.run('print("ok")', t)["tests"]["requirements"][0]["ok"] is False
    assert runner.run('n = int("1")\nprint("ok")', t)["tests"]["requirements"][0]["ok"] is True
    assert runner.run('import math\nprint("ok" if math.floor(1.5) else "")', {"stdout": "ok", "requirements": [{"code": "uses('floor')", "message": "m"}]})["tests"]["requirements"][0]["ok"] is True
