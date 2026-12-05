# Primer — Product Requirements Document

**Owner:** JC · **Status:** MVP built and in daily use · **Last updated:** November 2026

## TL;DR

Primer is a modular, gamified classroom for self-directed learners. You upload your own course materials (PDF slides, notes, Python scripts, notebooks), approve a proposed outline, and Primer turns them into short, hands-on lessons in a Mimo-style "read one idea, then do something with it" rhythm. Code exercises run real Python in the browser and are graded by output, not by matching text. Progress, spaced review and streaks carry across sessions and devices.

The first course it serves is a short course on generative and agentic AI with Python. The core is subject-agnostic: a new subject means a new exercise module, not a new app.

---

## 1. Idea validation

This section applies the Idea Validation Framework: a clearly defined user, a meaningful problem, and a strong "why now".

### A) A clearly defined user

**Primary user: JC, the self-directed upskiller.**

| | |
| --- | --- |
| **Who** | A full-time digital product designer taking a short course on generative and agentic AI alongside graduate studies. Strong in visual and systems thinking; no programming background. |
| **Learning now** | Generative AI, agentic AI, data analysis and Python, from course-provided slides, PDFs, Python practice files and notebooks. |
| **How they study** | Alone and self-paced. Mostly 5–15 minute bursts on a phone, longer sessions at a desk. |
| **What works for them** | Bite-sized practice with instant feedback; plain-language explanations; clear criteria for what "correct" means. |
| **Goal** | Genuinely understand the material (read and write basic Python, explain AI concepts) and keep a study habit through a full schedule. |

**Who this is not for (yet):** classrooms and teachers, learners without their own materials, study groups. The design is tested against one question: *does this help JC actually learn, in the time JC really has?*

**Why this user is a good first user:** the builder is the user, so feedback loops are immediate; the course has a real deadline and real materials; and the pattern (a professional learning a new domain from materials someone else wrote) is common, so the solution can generalise.

### B) A meaningful problem

**Problem statement.** Self-directed learners receive course materials that are *passive* (slides, PDFs, sample code) and assume background knowledge they don't have. No tool turns *their own* materials into active practice that sticks, so they read, feel productive, and forget.

**Evidence from the user's own study:**

| Option tried | What worked | What broke |
| --- | --- | --- |
| Mimo, Duolingo-style apps | The read → do rhythm, habit loops | Fixed curriculum; can't follow this course's topics, order or examples |
| Per-chat AI artifacts | Grounded in the uploaded materials | Rebuilt every chat, inconsistent format, progress lost, no review |
| The course platform as-is | Authoritative content | Passive; assumes a coding background |

**Why it matters:**
- **Frequency:** every course session (weekly) produces new materials that need turning into practice.
- **Severity:** without practice, a non-programmer can't write the Python the course expects; without review, concepts fade between sessions.
- **Trust is fragile:** a single wrong answer key teaches the wrong thing. Any solution must verify its own answers.

**Jobs to be done:**
1. When new materials arrive, turn them into something to *do*, so I stop studying passively.
2. When I get something wrong, bring it back later, so it actually sticks.
3. When I'm short on time, tell me the single most useful thing to do.
4. When I start a new subject, give me the same experience without setting anything up.

### C) Why now

| Shift | What it enables for Primer |
| --- | --- |
| **LLMs produce reliable structured output** | Lessons can be generated as strict JSON that matches a schema, so an app can play them back consistently. A year or two ago this needed fragile parsing. |
| **Generation is cheap enough for one person** | Prompt caching and a small, fast model for checking make a whole session's lessons affordable for an individual learner. |
| **Python runs in the browser (WebAssembly)** | Real code execution and grading on a phone, offline, with no server. This is what makes "graded by output" possible on mobile. |
| **Managed backends have useful free tiers** | Accounts and cross-device sync without running a database server. |
| **Demand for AI upskilling** | Working professionals are being asked to learn AI and Python on top of full-time jobs, mostly from short courses with passive materials. |
| **The user's own timing** | The course is happening now; materials arrive weekly. A tool that helps after the course ends is worth much less. |

### Validation so far

The MVP was built and used on the real course. What we learned:

| Assumption | How it was tested | Result |
| --- | --- | --- |
| The read → do rhythm works for this learner | Studied the sample course and the first generated sessions | **Holds.** Kept as the core loop. |
| Generated answer keys can be trusted | Every code answer is run by a verifier before saving; wrong keys go back for repair | **Holds with verification.** The repair loop catches wrong keys before the learner sees them. |
| Grading code against hidden checks is fair | Real use: a correct answer that removed quotes instead of using `float()` was marked wrong | **Failed, then fixed.** Output is now the source of truth; method requirements must be stated up front in a "To pass" checklist. |
| Progress stored in one browser is enough | Real use: progress appeared lost after opening a different deploy address | **Failed, then fixed.** Accounts and cross-device sync added. |
| Learners want descriptive lesson text | Real use: descriptions felt heavy | **Failed, then fixed.** Titles only; one-sentence descriptions for projects, sessions and courses. |
| Course materials include Python scripts | Real course materials | **Confirmed.** `.py` support added. |
| Upload-to-lesson takes under 3 minutes | Not yet timed | **To measure.** |
| Generation costs under US$1 per session | The app shows cost per job | **To measure** over the next sessions. |

---

## 2. Goals, non-goals and success metrics

**Goals**
1. Turn any subject's materials into a ready lesson path with minimal effort.
2. Teach by doing: every idea is followed by an exercise suited to the subject.
3. Keep progress and weak spots across sessions and devices, and resurface them at the right time.
4. Stay trustworthy: lessons stick to the materials, and every answer key is verified.
5. Stay modular: a new subject means a new module, never a core change.

**Non-goals (for now):** multiple learners, leaderboards and social features; a public content library; teaching without uploaded materials; a native iOS app; monetisation.

**Success metrics** (targets to validate, not benchmarks)

| Metric | Target | Status |
| --- | --- | --- |
| Course sessions turned into lessons | Every session | In progress |
| Time from upload to playable lesson | Under 3 min for one lecture | To measure |
| Exercises flagged as wrong or ungrounded | Under 2% | Flags are recorded in the app |
| First-try accuracy on review items | Rising week over week | Data collected per concept |
| Study days per week | 4+ | Streak tracked, with 2 rest days a week |
| AI cost per session | Under US$1 | Shown per job; to measure |

---

## 3. Scope

### Shipped (MVP)

| Area | What's included |
| --- | --- |
| **Lesson player** | Concept → exercise rhythm; hints; two tries, then the answer with a walkthrough; missed items come back at the end; resumable mid-lesson |
| **Exercise modules** | Core pack (multiple choice, scenario, match, order, fill the blank, flashcard) and Python (tap to fill, reorder lines, predict the output, fix the bug, write it yourself) |
| **Code runner** | Python in the browser, off the main thread; 5-second limit; plain-language errors; works offline once loaded |
| **Grading** | Output is the source of truth; stated requirements shown as a "To pass" checklist; hidden checks never fail a correct output |
| **Generation** | Upload → outline review → lessons written, verified by running the code, repaired, grounding-checked → added to the path. Continues the current course and builds on what was already taught. |
| **Retention** | Per-concept mastery with a 1 → 3 → 7 → 14 → 30 day ladder, a daily review queue capped at 20, warm-ups, glossary, session recap |
| **Motivation** | XP, a streak with two free rest days a week, an optional daily goal. No lives. |
| **Progress** | Saved on the device; optional account with cross-device sync that merges progress; backup file export and restore |
| **Materials** | Settings lists every session and the files it came from |
| **Layout** | Mobile-first; on wide screens, code opens in a right-hand panel beside the lesson (50/50) |

### Next

- Banner on Home while lessons are being written, so a finished batch is never missed
- Regenerate a single lesson or exercise; flagged items repaired automatically
- Data and Formula modules (whichever the next course needs)
- Slides (.pptx) and scanned pages (OCR)

---

## 4. Key scenarios

| Scenario | Context | What Primer does |
| --- | --- | --- |
| New session's materials arrive | Desk | Upload files, check the outline, lessons appear at the end of the path |
| Commute or break | Phone, 5–15 min, patchy signal | Resume mid-lesson, or do the review round; works offline |
| Stuck on an exercise | Any device | Hint, then the answer with a walkthrough after two tries |
| Code doesn't run | Any device | The error explained in plain words, pointing at the line |
| An exercise seems wrong | Any device | Flag it from the feedback panel |
| Switching devices | Phone ↔ laptop | Sign in; progress merges |

---

## 5. Risks

| Risk | Likelihood | Impact | Mitigation |
| --- | --- | --- | --- |
| Generated lessons are wrong or off-course | Medium | Learner learns the wrong thing, loses trust | Outline approval, code verification and repair, grounding check, flags |
| Grading feels unfair | Medium | Frustration, abandoned exercises | Output-first grading; criteria stated before answering |
| Building crowds out studying (builder = learner) | High | Course falls behind | Ship small changes; use the app for the real course immediately |
| Generation cost too high | Medium | Learner stops uploading | Prompt caching, a cheaper model for checks, cost shown per job |
| Free-tier services pause or change | Medium | Sync or generation unavailable | Local-first app keeps working; backups; services are swappable |

---

## 6. Decisions made

| Decision | Choice | Why |
| --- | --- | --- |
| Platform | Installable web app (PWA) | Browser Python, phone and laptop from one codebase |
| Generation service | Python (FastAPI) on Render | The verifier runs Python anyway; jobs run for minutes, which serverless hosts cut off |
| Accounts and sync | Supabase with per-user row-level security | Sign-in and database without running a server |
| Sign-in method | Email and password | Works inside a Home Screen app without custom email setup |
| Second module | Decide when the next course is chosen | Avoids building modules nobody needs |
| AI-graded "explain it back" | Later, opt-in, clearly labelled | Trades grading consistency for depth |

---

## 7. Code attribution policy

The codebase, repository and Git history carry no attribution to the tools used to build them. The full policy and its enforcement (commit hooks and a CI scan) are in [`docs/attribution-policy.md`](attribution-policy.md).
