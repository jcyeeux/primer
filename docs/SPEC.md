# Primer — Spec & Architecture

This document turns the [PRD](PRD.md) into a technical plan: the AI capability, each component's inputs and outputs, acceptance criteria, and the system architecture.

---

## 1. AI capability

**Primary capability: generation.** Primer *generates* structured, interactive lessons (concept screens, exercises, answer keys and pass criteria) from the learner's own course materials.

| Capability | Used? | Where |
| --- | --- | --- |
| **Generation** | ✅ Primary | Drafting lessons as strict JSON; repairing exercises that fail verification |
| **Summarisation** | ✅ Supporting | Proposing the session outline: lessons, concepts with one-sentence definitions, prerequisites, conflicts found in the materials |
| **Classification** | ✅ Supporting | Grounding check: each concept and answer is classified as *supported* or *not supported* by the materials |
| Chat | ❌ | Not needed; the learner never talks to the model |
| Search | ❌ | Not needed; all materials fit in one cached prompt |

**Design rule: the AI writes lessons but never grades them.** Grading is deterministic and runs on the device: instant, free, offline, consistent. The model's output is never trusted without checks: every code answer key is executed before it is saved.

**Models** (set in `server/primer_server/provider/`, changeable by environment variable):

| Stage | Model | Effort | Why |
| --- | --- | --- | --- |
| Outline | Opus 5.5 | high | Reads the whole session's materials and plans the teaching order |
| Draft and repair | Opus 5.5 | high | Correctness and explanation quality matter most here |
| Grounding check | Haiku 5.5 | low | A simple yes/no classification; a cheaper model is enough |

All calls use **structured outputs** (a strict JSON schema per stage), **streaming**, **prompt caching** of the materials (shared across every call in a session), and a **server-side refusal fallback** on the large model.

---

## 2. Components: inputs, outputs and rules

### 2.1 Extract (server)

| | |
| --- | --- |
| **Input** | Files: `.pdf`, `.py`, `.ipynb`, `.md`, `.txt` (up to 40 MB each) |
| **Output** | Chunks of text, each tagged with a source reference: `lecture.pdf p.4`, `practice.py lines 12-40`, `notebook.ipynb cell 7`, `notes.md §2 Heading` |
| **Rules** | Pages with no text layer are listed as skipped. `.py` files split at `# %%` cells, otherwise at top-level functions and classes. Unsupported types get a plain message (e.g. "export the slides as PDF first"). Materials over ~600K characters are rejected with advice to split them; nothing is silently truncated. |

### 2.2 Outline (AI: summarisation)

| | |
| --- | --- |
| **Input** | All chunks; the course title and the concepts it already taught (so new lessons build on them) |
| **Output** | `{ title, summary, language, modules[], prerequisites[], conflicts[], lessons[{ title, summary, kind, source_refs[], concepts[{ name, definition }] }] }` |
| **Rules** | 3–6 lessons plus one mini project. Session summary and project summary are one sentence; lesson summaries are empty. A concept already taught keeps its id, so mastery carries over. The learner can rename or remove lessons and concepts, and switch modules, before anything else runs. |

### 2.3 Draft (AI: generation)

| | |
| --- | --- |
| **Input** | The approved outline lesson, its concepts, concepts taught earlier, enabled modules and their guidance |
| **Output** | `screens[]`, where each screen is a concept (title, body, optional code, optional caveat) or an exercise (module, type, difficulty 1–3, prompt, hint, explanation, `data_json`, source_ref) |
| **Rules** | Starts with a concept screen; never two concept screens in a row; every concept gets an exercise; exercises go from recognition to production. Code exercises always define the expected output; method requirements are optional and shown to the learner. |

### 2.4 Verify and repair (deterministic + AI)

| | |
| --- | --- |
| **Input** | Drafted screens |
| **Output** | Screens that pass every check, plus a log of repairs and drops |
| **Checks** | Schema per exercise type. **Python:** every example runs; `predict` answer key equals the real output; every solution passes its tests; a fix-the-bug starter must miss a stated criterion; only standard-library imports; no `input()`. |
| **Repair loop** | Problems (with the real error) go back to the model, up to 2 repairs. Then the failing exercise is dropped and logged, and the concept/exercise rhythm is restored. |

### 2.5 Ground (AI: classification)

| | |
| --- | --- |
| **Input** | Concept screens and core-pack answers, plus the materials |
| **Output** | `items[{ index, supported, note }]` |
| **Rules** | An unsupported concept screen is labelled "Extra context: not from your materials". An unsupported answer is dropped. |

### 2.6 Grade (app, deterministic)

| Exercise | Input | Correct when |
| --- | --- | --- |
| Multiple choice, scenario, predict | Chosen option | It is the answer key (predict keys were produced by running the code) |
| Match, order, reorder lines, tap to fill, fill the blank | Pairs, order, tokens, text | Exact match (reorder lines also accepts any order that prints the same) |
| Fix the bug, write it yourself | Code | **The printed output matches**, and every **stated** requirement is met. Hidden checks never fail a correct output. |

**Feedback contract:** hint before submitting (no penalty); on submit, right or wrong with the reason; after two misses, the answer with a walkthrough, and the item returns at the end of the lesson. Wrong code output is shown next to the expected output.

### 2.7 Sync (app ↔ account)

| | |
| --- | --- |
| **Input** | This device's progress snapshot; the account's copy |
| **Output** | A merged snapshot saved to both |
| **Merge rules** | XP per day: maximum per day. Study days and completed lessons: union. Each lesson run and concept: the most recent wins. Sessions and courses: union. Settings: this device wins. Deliberate resets (full reset, replaced session, restored backup) are recorded and respected, so merging never brings reset progress back. |

---

## 3. Acceptance criteria

Each criterion is checked automatically in CI unless marked *manual*.

| # | Criterion | Verified by |
| --- | --- | --- |
| **Generation pipeline** | | |
| AC1 | PDF, `.py`, `.ipynb`, `.md` and `.txt` are extracted with a source reference per chunk | `server/tests/test_pipeline.py::test_extract_*` |
| AC2 | Unsupported files return a message saying what to do | `test_extract_rejects_slides_with_a_clear_message`, `test_unsupported_file_explains_itself` |
| AC3 | A wrong `predict` answer key is caught by running the code | `test_python_verifier_catches_wrong_key_and_bad_imports` |
| AC4 | A failing exercise is repaired using the real error, and dropped after 2 failed repairs, keeping the concept/exercise rhythm | `test_repair_loop_fixes_a_wrong_answer_key`, `test_unfixable_exercise_is_dropped_and_rhythm_kept` |
| AC5 | Unsupported concepts are labelled; unsupported answers are dropped | `test_grounding_labels_and_drops` |
| AC6 | A job that fails midway resumes without redoing finished lessons | `test_job_runs_saves_per_lesson_and_resumes` |
| AC7 | Continuing a course reuses known concept ids and tells the model what was already taught | `test_continuing_a_course_reuses_known_concepts` |
| AC8 | The API requires the access token when one is set; errors reach the app with a reason | `test_token_is_required_when_set`, `test_crashes_still_reach_the_app_with_a_reason` |
| **Grading and content** | | |
| AC9 | A correct output passes even if hidden checks fail; stated requirements always count; `uses("float")` detects a real call | `test_runner_reports_output_and_asserts_separately`, `test_stated_requirements_can_check_the_method`, `test_uses_is_not_fooled_by_substrings` |
| AC10 | Every built-in lesson passes verification (keys, tests, rhythm) | `npm run verify` |
| **Progress and sync** | | |
| AC11 | Streak forgives two rest days a week; the review ladder moves out on success and back on a miss | `src/core/progress.test.ts` |
| AC12 | Merging two devices keeps progress from both, doesn't double-count a day, and respects resets | `src/core/merge.test.ts` |
| **App** | | |
| AC13 | The app type-checks and builds as an installable, offline-capable web app | `npm run build` |
| AC14 | No tool attribution in code, commits, PRs or release notes | Attribution scan in CI |
| AC15 | A full lesson can be completed on a 390 px phone screen with code running | *Manual (browser test)* |
| AC16 | On screens ≥ 1080 px, code opens in a right-hand panel splitting the screen 50/50 | *Manual (browser test)* |

---

## 4. System architecture

```mermaid
flowchart LR
  subgraph Device["Learner's device"]
    UI["Web app (React PWA)<br/>lessons, review, path, settings"]
    PY["Python runner<br/>(WebAssembly, web worker)"]
    IDB[("IndexedDB<br/>progress, courses")]
    UI <--> PY
    UI <--> IDB
  end

  subgraph Vercel["Vercel (static hosting)"]
    STATIC["App files + Python runtime"]
  end

  subgraph Render["Render (container)"]
    API["Generation service (FastAPI)"]
    VER["Verifier<br/>(isolated Python runs)"]
    DISK[("Disk: jobs,<br/>extracted text")]
    API --> VER
    API <--> DISK
  end

  subgraph AI["AI layer (LLM provider API)"]
    LLM["Opus 5.5: outline, draft, repair<br/>Haiku 5.5: grounding check"]
  end

  subgraph Supabase["Supabase"]
    AUTH["Auth (email + password)"]
    DB[("Postgres: progress<br/>row-level security")]
  end

  STATIC -- "load once, cache offline" --> UI
  UI -- "upload, outline, job status<br/>(access token)" --> API
  API -- "structured JSON requests" --> LLM
  UI -- "sign in" --> AUTH
  UI -- "sync progress (own row only)" --> DB
```

| Layer | Technology | Responsibility |
| --- | --- | --- |
| **UI** | React 18 + TypeScript, Vite, installable PWA | Lesson player, exercise renderers, path, review, glossary, playground, settings. Local-first: works offline. |
| **Code runner** | Python (Pyodide/WebAssembly) in a web worker | Runs learner code off the main thread; 5-second limit; plain-language errors. Served by the app itself and cached. |
| **Module system** | `src/modules/*` (app) and `server/primer_server/modules/*` (server) | Each module ships: exercise schema, renderer, grader, verifier, generator guidance. The core never knows the subject. |
| **Backend** | FastAPI on Render (Docker) | Extract, outline, jobs, verification. Holds the AI key. Access-token protected; CORS allowlist. |
| **AI layer** | LLM provider API via one provider module | Outline (summarisation), draft and repair (generation), grounding (classification). Structured outputs, caching, fallback. |
| **Data** | IndexedDB (device), Supabase Postgres (account), Render disk (jobs) | Progress and courses on the device; a synced copy per account; job state for resuming |

### 4.1 Data flow: materials to lessons

```mermaid
sequenceDiagram
  actor L as Learner
  participant A as App
  participant S as Generation service
  participant M as LLM
  participant V as Verifier

  L->>A: Drop lecture.pdf + practice.py
  A->>S: Upload files
  S->>S: Extract text with source refs
  A->>S: Request outline (course + known concepts)
  S->>M: Outline request (materials cached)
  M-->>S: Outline JSON
  S-->>A: Outline
  L->>A: Edit and approve outline
  A->>S: Start job
  loop Each lesson
    S->>M: Draft lesson
    M-->>S: Screens JSON
    S->>V: Run every code answer
    alt Problems found
      S->>M: Repair with real errors (max 2)
    end
    S->>M: Grounding check (cheap model)
    S->>S: Save lesson (resumable)
  end
  A->>S: Poll job status
  S-->>A: Session JSON
  A->>A: Re-run every code answer on device
  L->>A: Add to course
```

### 4.2 Data flow: studying and syncing

1. The learner answers an exercise; the app grades it on the device and updates progress in IndexedDB.
2. About 1.5 seconds later (or on reconnecting, or on returning to the app), the sync engine reads the account's copy, merges it with the device's, and saves the result to both.
3. Postgres row-level security lets each signed-in person read and write only their own row; signed-out visitors have no access.

---

## 5. Security and privacy

| Concern | Measure |
| --- | --- |
| AI key exposure | The key lives only on the generation service; the app never sees it |
| Strangers spending AI credit | Access token required on every generation request |
| Cross-site access | CORS allowlist (`PRIMER_ALLOWED_ORIGINS`), forgiving of paste slips, logging blocked origins |
| Untrusted generated code | Verified in a separate interpreter: 5-second limit, 512 MB memory cap, empty environment, unprivileged user |
| Account data | Row-level security: own row only; no anonymous access; sign-ups disabled after the owner's account exists |
| Public keys in the app | Only the Supabase URL and publishable key, both public by design |
| Uploaded files | Not stored; only extracted text is kept, so a job can resume |

---

## 6. Non-functional requirements

| Requirement | Target |
| --- | --- |
| Offline study | Lessons, grading and the code runner work offline after the first load |
| Responsiveness | No animation over 300 ms for UI; feedback is instant (on-device grading) |
| Accessibility | Keyboard support, visible focus, reduced-motion respected, WCAG AA contrast |
| Phone-first | Usable from 375 px wide; code in a panel beside the lesson from 1080 px |
| Cost | Under US$1 per session (to be measured) |

---

## 7. Configuration

| Where | Variable | Purpose |
| --- | --- | --- |
| App (`.env.production`) | `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` | Accounts and sync (public values) |
| Generation service | Provider API key (see `server/primer_server/provider/README.md`) | AI calls |
| Generation service | `PRIMER_ACCESS_TOKEN` | Protects the API |
| Generation service | `PRIMER_ALLOWED_ORIGINS` | The app's address |
| Generation service | `PRIMER_OUTLINE_MODEL`, `PRIMER_DRAFT_MODEL`, `PRIMER_CHECK_MODEL` | Model choice per stage |
| GitHub secrets | `VERCEL_DEPLOY_HOOK_URL`, `RENDER_DEPLOY_HOOK_URL` | Deploy after CI passes |

---

## 8. CI/CD

GitHub Actions (`.github/workflows/ci.yml`) runs on every push and pull request:

| Job | Steps |
| --- | --- |
| **check** (app) | Install → attribution scan (files, recent commits, PR text) → unit tests → content verification (runs every answer key) → type-check and build |
| **generator** (server) | Install → pipeline and API tests (with a stand-in model, no API key needed) |
| **deploy** (main only) | Runs only if both jobs pass: triggers the Vercel and Render deploy hooks |

Production deploys therefore happen only for commits on `main` that pass every check.
