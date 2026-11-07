# Primer

A modular, gamified classroom for self-directed learners. Primer turns your own course materials into short, hands-on lessons: read one idea, then do something with it, with instant feedback.

A subject-agnostic **core** handles the lesson path, player, review, XP and streak, glossary and recaps. Pluggable **modules** add subject-specific exercises. The first two are the **Core pack** (works for any subject) and **Python** (real code, run in the browser and graded by hidden tests).

## Status

| Milestone | State |
| --- | --- |
| M0 · Spike: hand-written lesson, Python running in the browser | Done |
| M1 · Player MVP: Core pack + Python modules, missed-item retry, XP, streak, local saving | Done |
| M2 · Generation: upload → outline approval → full lesson, verified | Built (`server/`). Needs a real-course run to meet its gate. |
| M3 · Retention: spaced review, warm-ups, glossary, recap, multiple courses | Early versions included |

## Run it

```bash
npm install
npm run dev
```

Other commands:

| Command | What it does |
| --- | --- |
| `npm run build` | Type-check and build the installable web app into `dist/` |
| `npm test` | Unit tests (streak, review ladder) |
| `npm run verify` | The verify step: runs every Python snippet, answer key and hidden test in `src/content/` |
| `npm run scan` | Attribution scan over all tracked files |
| `cd server && python -m pytest -q tests` | Generator pipeline tests, with a stand-in model (no API key needed) |

The Python runtime (Pyodide) is copied from `node_modules` into `public/pyodide/` on `dev` and `build`, so the app serves it itself. It loads in the background on first visit and is cached for offline use.

## How it's built

```
src/
  core/        schema, module contract, registry, progress + review logic, store, importer
  modules/
    core-pack/ choice, scenario, match, order, fill, flashcard
    python/    tap-fill, reorder, predict, fix-bug, write
  runner/      Python runner (web worker, 5 s timeout, stop) and plain-language errors
  screens/     home, path, player, review, glossary, playground, recap, import, settings
  ui/          code editor, highlighter, option lists, sheets, router
  content/     lesson data (JSON)
server/
  primer_server/  extract, pipeline, server-side module verifiers, jobs, API
  tests/          pipeline and API tests
public/
  py-worker.js   runs Python off the main thread
  py-harness.py  shared by the app and the verify script, so grading matches verification
```

**Module contract.** Every module ships five parts: an exercise schema (`validate`), a `Renderer`, a deterministic `grade`, verification, and `guidance` for the lesson generator. The core only talks to modules through `src/core/module.ts`, so a new subject means a new folder in `src/modules/` and one line in `src/core/registry.ts`.

**Grading.** Everything is graded on the device. Code is never string-matched: it runs against hidden tests (expected output and/or assert expressions), so `print('hi')` and `print("hi")` are both right. If Python can't load, code answers fall back to a normalised comparison with the model answer, and the learner is told.

**Progress.** Tracked per concept, not per question. A first-try success moves a concept up the interval ladder (1 → 3 → 7 → 14 → 30 days); a miss brings it back tomorrow. Review picks a different exercise for the concept each time, capped at 20 a day. The streak allows two free rest days a week. There are no lives.

**Storage.** Everything is saved on the device in IndexedDB. Nothing is sent anywhere.

## Generating lessons from your materials

The generator in `server/` is a small Python service: extract → outline (you approve it) → draft → verify by running the code → repair → grounding check → save. See `server/README.md` to run and deploy it, then connect it in **Settings → Lesson generator**. It holds the API key; the app never sees it.

## Accounts (optional)

Progress always saves on the device first. With accounts on, it's also kept in your account, and each device merges its progress with the account's copy, so nothing done offline is lost. Sign-in uses email and password, which also works inside an app added to the Home Screen.

Setup: a Supabase project with the `progress` table and its per-user rules (`docs/accounts.sql`), the site URL set to the app's address, new sign-ups switched off once your account exists, and `VITE_SUPABASE_URL` plus `VITE_SUPABASE_PUBLISHABLE_KEY` set in the host's environment variables (production values live in `.env.production`; see `.env.example`). Without them, the app works as before and the Account card stays hidden.

## Lesson files

Lessons can also be added as JSON from **Add materials**. The screen shows the proposed outline, runs every code answer to check it, and saves nothing until you approve. It also has a copyable brief that describes the exact file format. See `src/content/sample-course.json` for a full example.

## Contributing

Read `docs/attribution-policy.md`. Hooks in `.githooks/` are enabled by `npm install`, and CI repeats the same checks.
