"""Calls Claude with structured outputs. The API key is read from ANTHROPIC_API_KEY
on the server and never reaches the browser."""

from __future__ import annotations

import json
import os

import anthropic

# Drafting and outlining need the most careful model; the grounding check is a
# cheaper second pass, as the PRD specifies.
MODELS = {
    "outline": os.environ.get("PRIMER_OUTLINE_MODEL", "claude-opus-5-5"),
    "draft": os.environ.get("PRIMER_DRAFT_MODEL", "claude-opus-5-5"),
    "ground": os.environ.get("PRIMER_CHECK_MODEL", "claude-haiku-5-5"),
}
EFFORT = {"outline": "high", "draft": "high", "ground": "low"}

# $ per million tokens: input, output, cache write (5 min), cache read.
PRICES = {
    "claude-opus-5-5": (4.00, 20.00, 5.00, 0.20),
    "claude-sonnet-5-5": (2.00, 10.00, 2.50, 0.20),
    "claude-haiku-5-5": (0.10, 0.50, 0.125, 0.01),
}

# Server-side refusal fallback: on a policy decline the API re-runs the request on a
# suitable model in the same call. Not available for Haiku.
FALLBACK_MODELS = ("claude-opus-5-5", "claude-sonnet-5-5")


class ProviderError(RuntimeError):
    """A failure the job should report in plain words (and can be resumed after)."""


class ModelProvider:
    def __init__(self) -> None:
        self.client = anthropic.Anthropic(max_retries=4, timeout=600.0)
        self.cost_usd = 0.0

    def complete_json(self, *, task: str, instructions: str, materials: str, prompt: str, schema: dict) -> dict:
        model = MODELS[task]
        extra = {"betas": ["server-side-fallback-2026-07-01"], "fallbacks": "default"} if model in FALLBACK_MODELS else {}
        try:
            with self.client.beta.messages.stream(
                model=model,
                max_tokens=64000,
                # Stable prefix first: instructions, then the materials (cached across every
                # call in a session), then the per-call request.
                system=[
                    {"type": "text", "text": instructions},
                    {"type": "text", "text": materials, "cache_control": {"type": "ephemeral"}},
                ],
                messages=[{"role": "user", "content": prompt}],
                output_config={"effort": EFFORT[task], "format": {"type": "json_schema", "schema": schema}},
                **extra,
            ) as stream:
                message = stream.get_final_message()
        except anthropic.AuthenticationError as e:
            raise ProviderError("The server's API key was rejected. Check the key in the server's environment.") from e
        except anthropic.RateLimitError as e:
            raise ProviderError("Rate limited by the model provider. Resume the job in a minute.") from e
        except anthropic.BadRequestError as e:
            raise ProviderError(f"The model provider rejected the request: {e.message}") from e
        except anthropic.APIStatusError as e:
            raise ProviderError(f"Model provider error ({e.status_code}). Resume the job to retry.") from e
        except anthropic.APIConnectionError as e:
            raise ProviderError("Couldn't reach the model provider. Check the server's network, then resume.") from e

        self._track(message)
        if message.stop_reason == "refusal":
            raise ProviderError("The model declined to write this part. Try editing the outline, then resume.")
        if message.stop_reason == "max_tokens":
            raise ProviderError("The response was cut off. Split the lesson into smaller ones in the outline, then resume.")
        text = next((b.text for b in message.content if b.type == "text"), "")
        try:
            return json.loads(text)
        except json.JSONDecodeError as e:
            raise ProviderError("The model returned unreadable output. Resume the job to retry.") from e

    def _track(self, message) -> None:
        u = message.usage
        p = PRICES.get(message.model)
        if not p:
            return
        self.cost_usd += (
            (u.input_tokens or 0) * p[0]
            + (u.output_tokens or 0) * p[1]
            + (getattr(u, "cache_creation_input_tokens", 0) or 0) * p[2]
            + (getattr(u, "cache_read_input_tokens", 0) or 0) * p[3]
        ) / 1_000_000
