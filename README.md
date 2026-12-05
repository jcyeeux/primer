# Primer

**Turn your own course materials into short, hands-on lessons.**

Primer is a gamified classroom for self-directed learners. Upload a lecture's slides, notes or Python files, approve a proposed outline, and Primer writes lessons in a "read one idea, then do something with it" rhythm. Code exercises run real Python in your browser and are graded by their output. Progress, spaced review and streaks follow you across devices.

- **Live app:** https://primerjcy.vercel.app
- **Product requirements:** [docs/PRD.md](docs/PRD.md)
- **Spec & architecture:** [docs/SPEC.md](docs/SPEC.md)

---

## Features

| | |
| --- | --- |
| **Lessons from your materials** | Upload PDF, `.py`, `.ipynb`, `.md` or `.txt`. Review and edit the outline before any lessons are written. New sessions continue your course and build on what you've already learned. |
| **Verified answers** | Every code answer key is run before you see it. Failures are repaired or dropped, and a second pass checks content against your materials. |
| **Fair grading** | Code is judged by what it prints. Any required method is stated up front in a "To pass" checklist. |
| **11 exercise types** | Multiple choice, scenario, match, order, fill the blank, flashcard; tap to fill, reorder lines, predict the output, fix the bug, write it yourself |
| **Retention** | Per-idea mastery, spaced review (1 → 3 → 7 → 14 → 30 days), warm-ups, glossary, session recap |
| **Motivation without guilt** | XP, a streak with two free rest days a week, an optional daily goal, no lives |
| **Works anywhere** | Installable, works offline, phone-first; code opens beside the lesson on wide screens |
| **Your progress, everywhere** | Optional account with sync that merges progress from every device; backup files too |

---

## Quick start

Requirements: Node 20+, and Python 3.11+ for the generation service.

```bash
npm install
npm run dev
```

The app runs at http://localhost:5173 with a built-in sample course. Generating lessons from your own materials needs the generation service:

```bash
cd server
python -m venv .venv && . .venv/bin/activate
pip install -r requirements-dev.txt
cp .env.example .env    # add the API key and an access token
set -a && . ./.env && set +a
uvicorn primer_server.app:app --port 8787
```

Then in Primer: **Settings → Lesson generator**, address `http://localhost:8787`, plus your token.

### Commands

| Command | What it does |
| --- | --- |
| `npm run dev` | Start the app locally |
| `npm run build` | Type-check and build the installable app into `dist/` |
| `npm test` | Unit tests (streak, review ladder, sync merge) |
| `npm run verify` | Run every Python example, answer key and test in the built-in lessons |
| `npm run scan` | Attribution scan over all tracked files |
| `cd server && python -m pytest -q tests` | Generation pipeline and API tests, with a stand-in model (no API key needed) |

---

## How it's built

```
Device (React PWA)  ──►  Generation service (FastAPI, Render)  ──►  LLM provider API
   │  Python runner (WebAssembly)        │  Verifier (isolated Python runs)
   │  IndexedDB (local-first)            └  Disk: jobs, extracted text
   └──► Supabase: sign-in + progress sync (row-level security)
```

| Part | Where | Role |
| --- | --- | --- |
| App | `src/` | Lesson player, exercise modules, path, review, settings, sync |
| Python runner | `public/py-worker.js`, `public/py-harness.py` | Runs and grades code in the browser; the same harness verifies answers on the server |
| Generation service | `server/` | Extract → outline → draft → verify and repair → grounding check → save |
| Lesson content | `src/content/` | The built-in sample course (JSON) |

**Modules.** Each subject's exercises live in a module (`src/modules/` and `server/primer_server/modules/`) that ships five parts: schema, renderer, grader, verifier and generator guidance. The core never knows the subject, so adding one means adding a module.

**AI capability.** Primer *generates* lessons; it also summarises materials into an outline and classifies content as supported or not by the materials. The AI never grades: grading runs on the device. Details in [docs/SPEC.md](docs/SPEC.md).

### Project structure

```
src/
  core/        schema, module contract, progress and review logic, store, sync and merge, importer
  modules/     core-pack (any subject) and python (runnable code)
  runner/      Python runner client and plain-language errors
  screens/     home, path, player, review, glossary, playground, recap, add materials, settings
  ui/          code editor, highlighter, option lists, dialog, router
  content/     built-in lessons
server/
  primer_server/  extract, pipeline, module verifiers, jobs, API, provider
  tests/          pipeline and API tests
docs/          PRD, spec, database setup, attribution policy
```

---

## Deployment

| Part | Host | Config |
| --- | --- | --- |
| App | Vercel | `vercel.json`; account settings in `.env.production` (public values) |
| Generation service | Render (Docker, Starter plan with a disk) | `render.yaml`, `server/Dockerfile`; secrets set in Render |
| Accounts | Supabase | `docs/accounts.sql` creates the table and per-user rules |

Step-by-step setup for each is in [server/README.md](server/README.md) and [docs/SPEC.md §7](docs/SPEC.md#7-configuration).

## CI/CD

GitHub Actions ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)) runs on every push and pull request:

1. **check:** attribution scan, unit tests, content verification, build
2. **generator:** pipeline and API tests
3. **deploy:** on `main` only, after both pass. Triggers the Vercel and Render deploy hooks.

Automatic deploys on Vercel and Render are switched off, so a commit reaches production only through this pipeline. To enable it, add two repository secrets under **GitHub → Settings → Secrets and variables → Actions**:

| Secret | Where to get it |
| --- | --- |
| `VERCEL_DEPLOY_HOOK_URL` | Vercel → Project → Settings → Git → Deploy Hooks (branch `main`) |
| `RENDER_DEPLOY_HOOK_URL` | Render → primer-generator → Settings → Deploy Hook |

---

## Privacy

Progress is saved on your device first. With an account, a copy is stored in Supabase, where only you can read it. Uploaded files are never stored: the generation service keeps only extracted text so a job can resume. The AI key stays on the generation service.

## Contributing

Read [AGENTS.md](AGENTS.md) and [docs/attribution-policy.md](docs/attribution-policy.md). Hooks in `.githooks/` are enabled by `npm install`; CI repeats the same checks.
