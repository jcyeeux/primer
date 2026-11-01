"""Thin generation service. Studying never needs it; generating does.

    uvicorn primer_server.app:app --port 8787
"""

from __future__ import annotations

import logging
import os
import secrets
import time

from fastapi import Depends, FastAPI, File, Header, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel

from . import jobs, pipeline
from .extract import ExtractError, extract, render
from .modules import MODULES

ACCESS_TOKEN = os.environ.get("PRIMER_ACCESS_TOKEN", "")


def _origin(value: str) -> str:
    """Forgives common slips when pasting an address: quotes, spaces, a trailing slash, capitals, a path."""
    v = value.strip().strip("'\"").strip().rstrip("/").lower()
    if v and "://" not in v:
        v = "https://" + v
    scheme, _, rest = v.partition("://")
    return f"{scheme}://{rest.split('/')[0]}" if rest else v


ORIGINS = [_origin(o) for o in os.environ.get("PRIMER_ALLOWED_ORIGINS", "http://localhost:5173,http://localhost:4173").split(",") if _origin(o)]
log = logging.getLogger("primer")
logging.basicConfig(level=logging.INFO)
MAX_UPLOAD = 40 * 1024 * 1024

app = FastAPI(title="Primer generation service")

# Middleware order matters: the last one added runs first. CORS must wrap everything,
# including error replies, or the browser hides the real error behind "couldn't reach".


@app.middleware("http")
async def report_errors(request, call_next):
    started = time.monotonic()
    try:
        response = await call_next(request)
    except Exception as e:
        log.exception("%s %s failed", request.method, request.url.path)
        return JSONResponse({"detail": f"The generator hit an error ({e.__class__.__name__}: {str(e)[:200]}). Its logs have the details."}, status_code=500)
    if request.url.path.startswith("/api/") and request.url.path != "/api/health":
        log.info("%s %s -> %s in %.1fs", request.method, request.url.path, response.status_code, time.monotonic() - started)
    return response


@app.middleware("http")
async def explain_blocked_origin(request, call_next):
    # Browsers hide the reason a cross-site request failed. Say it in the server log instead.
    origin = request.headers.get("origin")
    if origin and origin.lower().rstrip("/") not in ORIGINS:
        log.warning("Blocked a request from %s. To allow it, set PRIMER_ALLOWED_ORIGINS=%s", origin, origin)
    return await call_next(request)


app.add_middleware(CORSMiddleware, allow_origins=ORIGINS, allow_methods=["GET", "POST"], allow_headers=["Authorization", "Content-Type"])
log.info("Accepting requests from: %s", ", ".join(ORIGINS))


def provider_factory() -> pipeline.Provider:
    from .provider.client import ModelProvider

    return ModelProvider()


def get_provider_factory():
    return provider_factory


def auth(authorization: str = Header(default="")) -> None:
    # Without a token anyone who finds the URL could spend your API credit.
    if not ACCESS_TOKEN:
        return
    if not secrets.compare_digest(authorization, f"Bearer {ACCESS_TOKEN}"):
        raise HTTPException(401, "Wrong or missing access token. Set it in Primer's Settings.")


@app.get("/")
def home() -> dict:
    return {"ok": True, "service": "Primer lesson generator", "health": "/api/health"}


@app.get("/api/health")
def health() -> dict:
    return {"ok": True, "tokenRequired": bool(ACCESS_TOKEN), "modules": list(MODULES)}


@app.post("/api/materials", dependencies=[Depends(auth)])
async def upload(files: list[UploadFile] = File(...)) -> dict:
    materials, errors = [], []
    for f in files:
        data = await f.read()
        log.info("Received %s (%.1f MB)", f.filename, len(data) / 1e6)
        if len(data) > MAX_UPLOAD:
            errors.append(f"{f.filename}: larger than 40 MB.")
            continue
        try:
            materials.append(extract(f.filename or "file", data))
        except ExtractError as e:
            errors.append(str(e))
    if not materials:
        raise HTTPException(400, " ".join(errors) or "No files received.")
    try:
        text = render(materials)
    except ExtractError as e:
        raise HTTPException(400, str(e)) from e
    mid = jobs.save_materials(materials)
    return {
        "materialsId": mid,
        "files": [{"name": m.name, "chunks": len(m.chunks), "skipped": m.skipped, "hasCode": m.has_code} for m in materials],
        "errors": errors,
        "characters": len(text),
    }


class KnownConcept(BaseModel):
    id: str
    name: str
    definition: str = ""


class OutlineRequest(BaseModel):
    materialsId: str
    sessionId: str = "s1"
    courseTitle: str = ""
    knownConcepts: list[KnownConcept] = []


@app.post("/api/outline", dependencies=[Depends(auth)])
def outline(req: OutlineRequest, factory=Depends(get_provider_factory)) -> dict:
    try:
        materials = jobs.load_materials(req.materialsId)
    except FileNotFoundError as e:
        raise HTTPException(404, "Those materials aren't on the server any more. Upload them again.") from e
    provider = factory()
    try:
        result = pipeline.propose_outline(
            provider,
            render(materials),
            any(m.has_code for m in materials),
            req.sessionId,
            [k.model_dump() for k in req.knownConcepts],
            req.courseTitle,
        )
    except Exception as e:
        raise HTTPException(502, str(e)) from e
    result["costUsd"] = round(provider.cost_usd, 4)
    result["skipped"] = {m.name: m.skipped for m in materials if m.skipped}
    return result


class JobRequest(BaseModel):
    materialsId: str
    outline: dict
    modules: list[str]


@app.post("/api/jobs", dependencies=[Depends(auth)])
def create_job(req: JobRequest, factory=Depends(get_provider_factory)) -> dict:
    modules = ["core"] + [m for m in req.modules if m in MODULES and m != "core"]
    lessons = req.outline.get("lessons") or []
    if not lessons or any(not l.get("concepts") for l in lessons):
        raise HTTPException(400, "Every lesson in the outline needs at least one concept.")
    job = jobs.create_job(req.materialsId, req.outline, modules)
    jobs.start(job["id"], factory)
    return _public(jobs.load_job(job["id"]))


@app.get("/api/jobs/{jid}", dependencies=[Depends(auth)])
def get_job(jid: str) -> dict:
    try:
        return _public(jobs.load_job(jid))
    except FileNotFoundError as e:
        raise HTTPException(404, "Job not found.") from e


@app.post("/api/jobs/{jid}/resume", dependencies=[Depends(auth)])
def resume(jid: str, factory=Depends(get_provider_factory)) -> dict:
    try:
        jobs.load_job(jid)
    except FileNotFoundError as e:
        raise HTTPException(404, "Job not found.") from e
    jobs.start(jid, factory)
    return _public(jobs.load_job(jid))


def _public(job: dict) -> dict:
    return {k: job[k] for k in ("id", "status", "lessons", "log", "costUsd", "error", "session")}
