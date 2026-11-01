"""Server half of the module contract: generator guidance, schema checks and verifiers.
The app half (renderers and graders) lives in src/modules/. Keep the two in step."""

from . import core, python

MODULES = {core.ID: core, python.ID: python}


def guidance(enabled: list[str]) -> str:
    return "\n\n".join(f"## Module: {m.NAME} (\"{m.ID}\")\n{m.GUIDANCE}" for k, m in MODULES.items() if k in enabled)
