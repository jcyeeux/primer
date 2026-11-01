# Project instructions

- Never add attribution to any tool or assistant in code, comments, commits, branch names, PRs, issues or docs. No co-author trailers. See `docs/attribution-policy.md`.
- Commits are authored as the project owner.
- Run `npm test`, `npm run verify`, `npm run scan` and `npm run build` before committing.
- The core (`src/core`, `src/screens`) must not know about any subject. Subject logic belongs in a module under `src/modules/`.
- Lesson content must pass `npm run verify`: every code answer key is checked by running it.
