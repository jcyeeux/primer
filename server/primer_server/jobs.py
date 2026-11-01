"""Materials and jobs on disk. Each finished lesson is saved as soon as it's done, so a
failure midway resumes from the last finished lesson instead of starting over."""

from __future__ import annotations

import json
import os
import threading
import time
import uuid
from pathlib import Path
from typing import Callable

from . import pipeline
from .extract import Material, render

DATA = Path(os.environ.get("PRIMER_DATA_DIR", Path(__file__).resolve().parents[1] / "data"))
_lock = threading.Lock()


def _write(path: Path, obj) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(obj, ensure_ascii=False))
    tmp.replace(path)


def save_materials(materials: list[Material]) -> str:
    mid = uuid.uuid4().hex[:12]
    _write(DATA / "materials" / f"{mid}.json", [m.to_dict() for m in materials])
    return mid


def load_materials(mid: str) -> list[Material]:
    path = DATA / "materials" / f"{os.path.basename(mid)}.json"
    if not path.exists():
        raise FileNotFoundError(mid)
    return [Material.from_dict(d) for d in json.loads(path.read_text())]


def job_path(jid: str) -> Path:
    return DATA / "jobs" / os.path.basename(jid) / "job.json"


def load_job(jid: str) -> dict:
    path = job_path(jid)
    if not path.exists():
        raise FileNotFoundError(jid)
    return json.loads(path.read_text())


def create_job(mid: str, outline: dict, modules: list[str]) -> dict:
    jid = uuid.uuid4().hex[:12]
    job = {
        "id": jid,
        "materialsId": mid,
        "outline": outline,
        "modules": modules,
        "status": "queued",
        "lessons": {l["id"]: {"title": l["title"], "state": "waiting"} for l in outline["lessons"]},
        "drafts": {},
        "log": [],
        "costUsd": 0.0,
        "error": None,
        "session": None,
        "createdAt": time.time(),
    }
    _write(job_path(jid), job)
    return job


def run_job(jid: str, provider_factory: Callable[[], pipeline.Provider]) -> None:
    """Runs (or resumes) a job. Lessons already drafted are kept."""
    job = load_job(jid)
    save = lambda: _write(job_path(jid), job)  # noqa: E731

    def log(line: str) -> None:
        job["log"].append(line)
        save()

    try:
        provider = provider_factory()
        materials = load_materials(job["materialsId"])
        text = render(materials)
        job["status"], job["error"] = "running", None
        save()
        for lesson in job["outline"]["lessons"]:
            if lesson["id"] in job["drafts"]:
                continue
            job["lessons"][lesson["id"]]["state"] = "drafting"
            save()
            screens = pipeline.draft_lesson(provider, text, job["outline"], lesson, job["modules"], log)
            job["drafts"][lesson["id"]] = screens
            job["lessons"][lesson["id"]]["state"] = "done" if screens else "dropped"
            job["costUsd"] = round(job["costUsd"] + provider.cost_usd, 4)
            provider.cost_usd = 0.0
            save()
        version = int(job["createdAt"])
        job["session"] = pipeline.assemble(job["outline"], job["drafts"], [m.name for m in materials], version)
        job["status"] = "done"
        save()
    except Exception as e:  # report every failure to the learner; the job can be resumed
        for l in job["lessons"].values():
            if l["state"] == "drafting":
                l["state"] = "waiting"
        job["status"], job["error"] = "failed", str(e) or e.__class__.__name__
        save()


def start(jid: str, provider_factory: Callable[[], pipeline.Provider]) -> None:
    with _lock:
        job = load_job(jid)
        if job["status"] == "running":
            return
        job["status"] = "running"
        _write(job_path(jid), job)
    threading.Thread(target=run_job, args=(jid, provider_factory), daemon=True).start()
