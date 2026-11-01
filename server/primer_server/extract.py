"""Extract stage: pull text and code from each file, keeping a page/slide/cell reference
for every chunk so lessons can point back to their source."""

from __future__ import annotations

import io
import json
import re
from dataclasses import asdict, dataclass, field

from pypdf import PdfReader

MAX_CHARS = 600_000  # roughly 150K tokens; longer materials should be split into sessions


@dataclass
class Chunk:
    ref: str
    text: str


@dataclass
class Material:
    name: str
    kind: str
    chunks: list[Chunk] = field(default_factory=list)
    skipped: list[str] = field(default_factory=list)
    has_code: bool = False

    def to_dict(self) -> dict:
        return asdict(self)

    @staticmethod
    def from_dict(d: dict) -> "Material":
        return Material(d["name"], d["kind"], [Chunk(**c) for c in d["chunks"]], d["skipped"], d["has_code"])


class ExtractError(ValueError):
    pass


def extract(name: str, data: bytes) -> Material:
    lower = name.lower()
    if lower.endswith(".pdf"):
        return _pdf(name, data)
    if lower.endswith(".ipynb"):
        return _notebook(name, data)
    if lower.endswith(".py"):
        return _python(name, data.decode("utf-8", errors="replace"))
    if lower.endswith((".md", ".markdown", ".txt")):
        return _text(name, data.decode("utf-8", errors="replace"))
    if lower.endswith((".pptx", ".ppt", ".key")):
        raise ExtractError(f"{name}: export the slides as PDF first. Slide files arrive in a later version.")
    raise ExtractError(f"{name}: this file type isn't supported yet. Use PDF, .md, .txt, .ipynb or .py.")


def _pdf(name: str, data: bytes) -> Material:
    try:
        reader = PdfReader(io.BytesIO(data))
    except Exception as e:  # pypdf raises several error types for damaged files
        raise ExtractError(f"{name}: couldn't read this PDF ({e}).") from e
    m = Material(name, "pdf")
    for i, page in enumerate(reader.pages, start=1):
        try:
            text = (page.extract_text() or "").strip()
        except Exception:  # one unreadable page shouldn't sink the whole file
            text = ""
        if len(text) < 20:
            # No text layer: a scanned page or an image-only slide.
            m.skipped.append(f"p.{i}")
            continue
        m.chunks.append(Chunk(f"{name} p.{i}", text))
        if _looks_like_code(text):
            m.has_code = True
    return m


def _notebook(name: str, data: bytes) -> Material:
    try:
        nb = json.loads(data)
    except json.JSONDecodeError as e:
        raise ExtractError(f"{name}: not a valid notebook file.") from e
    m = Material(name, "ipynb")
    for i, cell in enumerate(nb.get("cells", []), start=1):
        src = cell.get("source", "")
        text = "".join(src) if isinstance(src, list) else str(src)
        if not text.strip():
            continue
        if cell.get("cell_type") == "code":
            m.has_code = True
            text = f"```python\n{text}\n```"
        m.chunks.append(Chunk(f"{name} cell {i}", text))
    return m


PY_BLOCK = 60


def _python(name: str, source: str) -> Material:
    """Splits a script at "# %%" cells if it has them, otherwise at top-level
    functions and classes, keeping line numbers for each part."""
    m = Material(name, "py", has_code=True)
    lines = source.splitlines()
    if not any(l.strip() for l in lines):
        return m
    if any(l.startswith("# %%") for l in lines):
        starts = [i for i, l in enumerate(lines) if l.startswith("# %%")]
    else:
        starts = [i for i, l in enumerate(lines) if re.match(r"(def|class|async def) ", l)]
    starts = sorted({0, *starts})
    # Keep parts a readable size: split long ones, merge tiny neighbours.
    bounds = []
    for a, b in zip(starts, starts[1:] + [len(lines)]):
        for x in range(a, b, PY_BLOCK):
            bounds.append([x, min(x + PY_BLOCK, b)])
    merged: list[list[int]] = []
    for a, b in bounds:
        if merged and (b - merged[-1][0]) <= PY_BLOCK // 2:
            merged[-1][1] = b
        else:
            merged.append([a, b])
    for a, b in merged:
        part = "\n".join(lines[a:b]).strip("\n")
        if part.strip():
            m.chunks.append(Chunk(f"{name} lines {a + 1}-{b}", f"```python\n{part}\n```"))
    return m


def _text(name: str, text: str) -> Material:
    m = Material(name, "text")
    sections = re.split(r"\n(?=#{1,3} )", text)
    for i, sec in enumerate(sections, start=1):
        sec = sec.strip()
        if not sec:
            continue
        heading = sec.splitlines()[0].lstrip("# ").strip()[:60]
        m.chunks.append(Chunk(f"{name} §{i} {heading}", sec))
    m.has_code = "```" in text or _looks_like_code(text)
    return m


def _looks_like_code(text: str) -> bool:
    return bool(re.search(r"^\s*(def |import |from \w+ import|print\(|for \w+ in |\w+ = \[)", text, re.M))


def render(materials: list[Material]) -> str:
    """One string with every chunk tagged by its reference, for the model to cite."""
    parts = []
    for m in materials:
        for c in m.chunks:
            parts.append(f'<source ref="{c.ref}">\n{c.text}\n</source>')
    text = "\n\n".join(parts)
    if len(text) > MAX_CHARS:
        raise ExtractError(
            f"These materials are too long for one session ({len(text) // 1000}K characters, limit {MAX_CHARS // 1000}K). "
            "Split them into smaller sessions, for example one lecture at a time."
        )
    if not text.strip():
        raise ExtractError("No readable text found. If these are scanned pages, text recognition arrives in a later version.")
    return text
