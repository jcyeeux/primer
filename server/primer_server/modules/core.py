"""Core pack: exercise types that work for any subject. Graded by exact match."""

ID = "core"
NAME = "Core pack"
VERSION = 1

GUIDANCE = """Exercise types and their data_json shapes:
- "choice" (check understanding) and "scenario" (apply an idea to a realistic situation):
  {"scenario"?: "situation text (scenario only)", "options": [{"text": "...", "why": "one sentence on why it is right or wrong"}], "answer": <index of the right option>}
- "match" (vocabulary only): {"pairs": [["term", "meaning"], ...]}  (3-5 pairs)
- "order" (processes): {"steps": ["first", "second", ...]}  (in the correct order; 3-6 steps)
- "fill" (key terms): {"text": "sentence with ___ for each blank", "answers": [["accepted", "alternatives"], ...]}
- "flashcard" (recall, warm-ups only): {"front": "question", "back": "answer"}
Every option's "why" must be specific. Wrong options should be plausible mistakes a beginner would make.
The right answer must be clearly supported by the source materials."""


def validate(etype: str, d: dict) -> list[str]:
    if etype in ("choice", "scenario"):
        opts = d.get("options")
        if not isinstance(opts, list) or len(opts) < 2:
            return ["needs at least two options"]
        if any(not isinstance(o, dict) or not o.get("text") or not o.get("why") for o in opts):
            return ["every option needs text and a why"]
        if not isinstance(d.get("answer"), int) or not 0 <= d["answer"] < len(opts):
            return ["answer must be the index of an option"]
        if len({o["text"].strip().lower() for o in opts}) != len(opts):
            return ["two options have the same text"]
        return []
    if etype == "match":
        pairs = d.get("pairs")
        ok = isinstance(pairs, list) and len(pairs) >= 2 and all(isinstance(p, list) and len(p) == 2 for p in pairs)
        return [] if ok else ["needs at least two [term, meaning] pairs"]
    if etype == "order":
        steps = d.get("steps")
        return [] if isinstance(steps, list) and len(steps) >= 2 else ["needs at least two steps"]
    if etype == "fill":
        blanks = str(d.get("text", "")).count("___")
        if not blanks:
            return ["text has no ___ blanks"]
        answers = d.get("answers")
        return [] if isinstance(answers, list) and len(answers) == blanks and all(isinstance(a, list) and a for a in answers) else ["needs one list of accepted answers per blank"]
    if etype == "flashcard":
        return [] if d.get("front") and d.get("back") else ["needs a front and a back"]
    return [f'unknown exercise type "{etype}" for the core module']


def verify(screen: dict) -> list[str]:
    # Grounding of the answer is checked in the separate grounding pass.
    return []
