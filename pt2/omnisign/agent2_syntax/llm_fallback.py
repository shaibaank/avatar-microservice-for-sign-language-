from __future__ import annotations

import json
import os
import re

import httpx

OLLAMA_URL = os.getenv("OLLAMA_URL", "http://localhost:11434/api/generate")
OLLAMA_MODEL = os.getenv("OLLAMA_MODEL", "llama3.2:1b")

SYSTEM_PROMPT = """You are a sign language gloss generator. Convert English sentences into ISL gloss notation.
Rules:
- Use UPPERCASE words
- Remove articles (a, an, the)
- Remove copula (is, are, am) unless essential
- Use topic-comment order when possible
- Output only a JSON array of gloss tokens
Example: What is your name? -> [\"YOUR\", \"NAME\", \"WHAT\"]
"""


def _extract_json_array(raw: str) -> list[str]:
    match = re.search(r"\[[\s\S]*?\]", raw)
    if not match:
        return []
    try:
        parsed = json.loads(match.group())
    except json.JSONDecodeError:
        return []
    if not isinstance(parsed, list):
        return []
    return [str(item).strip().upper() for item in parsed if str(item).strip()]


def llm_to_gloss(text: str) -> list[str]:
    if not text:
        return []
    try:
        response = httpx.post(
            OLLAMA_URL,
            json={
                "model": OLLAMA_MODEL,
                "prompt": f"{SYSTEM_PROMPT}\nInput: {text}\nOutput:",
                "stream": False,
                "options": {"temperature": 0.1},
            },
            timeout=5.0,
        )
        response.raise_for_status()
        raw = response.json().get("response", "")
        return _extract_json_array(str(raw))
    except Exception:
        return []
