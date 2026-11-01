import json

from fastapi.testclient import TestClient

from conftest import LESSON_FIXED, PROJECT, FakeProvider
from primer_server import app as app_module


def client(monkeypatch, provider, token=""):
    monkeypatch.setattr(app_module, "ACCESS_TOKEN", token)
    app_module.app.dependency_overrides[app_module.get_provider_factory] = lambda: (lambda: provider)
    return TestClient(app_module.app)


def test_full_flow(monkeypatch, data_dir):
    import time

    c = client(monkeypatch, FakeProvider([LESSON_FIXED, PROJECT]))
    r = c.post("/api/materials", files=[("files", ("notes.md", b"# Lists\nA list holds values.", "text/markdown"))])
    assert r.status_code == 200, r.text
    mid = r.json()["materialsId"]
    outline = c.post("/api/outline", json={"materialsId": mid, "sessionId": "s4"}).json()
    assert outline["lessons"][0]["id"] == "s4-l1" and outline["modules"] == ["core", "python"]
    job = c.post("/api/jobs", json={"materialsId": mid, "outline": outline, "modules": outline["modules"]}).json()
    for _ in range(100):
        state = c.get(f"/api/jobs/{job['id']}").json()
        if state["status"] in ("done", "failed"):
            break
        time.sleep(0.05)
    assert state["status"] == "done", state
    assert len(state["session"]["lessons"]) == 2


def test_token_is_required_when_set(monkeypatch, data_dir):
    c = client(monkeypatch, FakeProvider([]), token="secret")
    assert c.get("/api/health").json()["tokenRequired"] is True
    files = [("files", ("n.md", b"# A\ntext here", "text/markdown"))]
    assert c.post("/api/materials", files=files).status_code == 401
    assert c.post("/api/materials", files=files, headers={"Authorization": "Bearer secret"}).status_code == 200


def test_unsupported_file_explains_itself(monkeypatch, data_dir):
    c = client(monkeypatch, FakeProvider([]))
    r = c.post("/api/materials", files=[("files", ("deck.pptx", b"x", "application/octet-stream"))])
    assert r.status_code == 400 and "PDF" in r.json()["detail"]


def test_home_says_it_is_running(monkeypatch, data_dir):
    c = client(monkeypatch, FakeProvider([]))
    assert c.get("/").json()["ok"] is True


def test_allowed_origins_forgive_paste_slips():
    from primer_server.app import _origin

    assert _origin(' "https://Primer-JC.vercel.app/" ') == "https://primer-jc.vercel.app"
    assert _origin("primer-jc.vercel.app/#/settings") == "https://primer-jc.vercel.app"
    assert _origin("http://localhost:4173") == "http://localhost:4173"


def test_crashes_still_reach_the_app_with_a_reason(monkeypatch, data_dir):
    from primer_server import app as m

    def boom(name, data):
        raise MemoryError("out of memory")

    monkeypatch.setattr(m, "extract", boom)
    monkeypatch.setattr(m, "ORIGINS", ["http://localhost:4173"])
    c = client(monkeypatch, FakeProvider([]))
    r = c.post("/api/materials", files=[("files", ("big.pdf", b"x", "application/pdf"))], headers={"Origin": "http://localhost:4173"})
    assert r.status_code == 500
    assert "MemoryError" in r.json()["detail"]
    assert r.headers.get("access-control-allow-origin") == "http://localhost:4173"
