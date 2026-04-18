from __future__ import annotations

import copy
import json
from pathlib import Path

GLOSS_PATH = Path("data/gloss_to_clip.json")

FALLBACK_CLIP = {
    "clip_id": "fingerspell_generic",
    "duration_ms": 600,
    "nmm": {"brow_neutral": 1.0},
}

if GLOSS_PATH.exists():
    GLOSS_MAP: dict[str, dict] = json.loads(GLOSS_PATH.read_text(encoding="utf-8"))
else:
    GLOSS_MAP = {}


def get_animation_sequence(gloss_tokens: list[str]) -> list[dict]:
    clips: list[dict] = []
    for token in gloss_tokens:
        key = token.upper()
        source = GLOSS_MAP.get(key, FALLBACK_CLIP)
        clip = copy.deepcopy(source)
        clip["gloss"] = key
        clips.append(clip)

    blended: list[dict] = []
    for index, clip in enumerate(clips):
        blended.append(clip)
        if index < len(clips) - 1:
            blended.append({"clip_id": "transition", "duration_ms": 150, "nmm": {}, "gloss": "_"})
    return blended
