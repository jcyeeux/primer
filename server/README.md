# Primer lesson generator

A thin service that turns course materials into verified lessons. The app works without
it (studying never needs it); generating does. It holds the model API key, so the key
never reaches the browser.

## Pipeline

1. **Extract**: text and code from PDF, .py, .ipynb, .md and .txt, keeping a page/section/cell/line ref per chunk. Python scripts split at `# %%` cells, else at top-level functions and classes. Pages without a text layer are listed as skipped.
2. **Outline**: lessons, concepts, prerequisites, a mini project, suggested modules, and any conflicts or outdated content found in the materials. You approve or edit it in the app.
3. **Draft**: one lesson at a time, as structured JSON.
4. **Verify**: each module checks its own exercises. Python runs every example, answer key and hidden test (the same harness the app uses). Failures go back to the model with the real error, up to 2 repairs, then the exercise is dropped and logged.
5. **Ground**: a cheaper second pass checks each concept and answer against the materials. Unsupported concepts are labelled "Extra context"; unsupported answers are dropped.
6. **Save**: each finished lesson is saved immediately, so a failure resumes from the last finished lesson.

The app then runs every code answer once more on the device before you add the session.

## Run locally

```bash
cd server
python -m venv .venv && . .venv/bin/activate
pip install -r requirements-dev.txt
cp .env.example .env   # fill in the key and a token
set -a && . ./.env && set +a
uvicorn primer_server.app:app --port 8787
```

Then in Primer: **Settings → Lesson generator**, address `http://localhost:8787`, and your token.

Tests (no API key needed; a stand-in model plays back canned lessons):

```bash
python -m pytest -q tests
```

## Deploy on Render

`render.yaml` at the repository root is a Render Blueprint.

1. In Render: **New → Blueprint**, pick this repository, and apply.
2. When asked, fill in the model API key and `PRIMER_ALLOWED_ORIGINS` (your Primer address, e.g. `https://primer.vercel.app`). `PRIMER_ACCESS_TOKEN` is generated for you: copy it from the service's **Environment** tab.
3. In Primer: **Settings → Lesson generator**, paste the service URL (`https://primer-generator.onrender.com` or similar) and the token, then **Test and save**.

The Blueprint uses a paid Starter instance with a 1 GB disk. Free instances sleep when idle
and have no disk, so a job can be lost if the instance restarts. To try it for free anyway,
remove the `disk` block and set `plan: free`.

## Deploy elsewhere

Jobs run for several minutes, so this needs a long-running host, not serverless functions.
Any container host works. Build from the repository root:

```bash
docker build -f server/Dockerfile -t primer-generator .
```

Set the variables in `.env.example`. Mount a volume at `/data` to keep jobs across restarts.

**Security.** Generated code runs during verification, in a separate interpreter with a
5-second limit, a memory cap, an empty environment, and as an unprivileged user when the
service runs as root. Run the service in a container.
Always set `PRIMER_ACCESS_TOKEN`. Uploaded files are not stored; only the extracted text
is kept (in `/data/materials`) so jobs can resume.
