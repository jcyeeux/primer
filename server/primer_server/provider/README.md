# Model provider

`client.py` is the only module that names the model provider, its SDK and its models.
The attribution scan allowlists this folder (see `docs/attribution-policy.md`).

| Variable | Default | What it's for |
| --- | --- | --- |
| `ANTHROPIC_API_KEY` | required | The API key. Lives only on the server. |
| `PRIMER_OUTLINE_MODEL` | `claude-opus-5-5` | Proposes the outline |
| `PRIMER_DRAFT_MODEL` | `claude-opus-5-5` | Writes and repairs lessons |
| `PRIMER_CHECK_MODEL` | `claude-haiku-5-5` | The cheaper grounding check |

Requests use structured outputs (a strict JSON schema per stage), streaming, prompt
caching of the materials (shared by every call in a session), and the server-side
refusal fallback (`fallbacks: "default"`) on the Opus and Sonnet models.

**Cost.** The job reports an estimate from token usage. A typical one-lecture session
(about 20 pages, 5 lessons) is roughly 6 calls on the draft model plus 5 cheap checks.
To trade quality for cost, set `PRIMER_DRAFT_MODEL=claude-sonnet-5-5`.
