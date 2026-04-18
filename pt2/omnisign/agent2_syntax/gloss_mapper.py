from __future__ import annotations

from collections.abc import Iterable

import sign_language_translator as slt

from llm_fallback import llm_to_gloss

STOPWORDS = {"a", "an", "the", "is", "are", "am"}


def _normalize_tokens(tokens: Iterable) -> list[str]:
    cleaned: list[str] = []
    for token in tokens:
        text = str(token).strip().upper()
        if not text:
            continue
        cleaned.append(text.replace(" ", "_"))
    return cleaned


def _try_text_to_sign_tokens(text: str) -> list[str]:
    pipeline = getattr(slt, "text_to_sign_tokens", None)
    if not callable(pipeline):
        return []

    # The package API can vary across releases, so we probe several signatures.
    candidate_calls = [
        lambda: pipeline(text, sign_language="isl"),
        lambda: pipeline(text, target_lang="isl"),
        lambda: pipeline(text, language="isl"),
        lambda: pipeline(text),
    ]

    for call in candidate_calls:
        try:
            out = call()
            if isinstance(out, dict) and "tokens" in out:
                out = out["tokens"]
            if isinstance(out, (list, tuple)):
                normalized = _normalize_tokens(out)
                if normalized:
                    return normalized
        except TypeError:
            continue
        except Exception:
            break
    return []


def _fallback_rule_based(text: str) -> list[str]:
    words = [
        word.strip(".,!?;:\"'`()[]{}").upper()
        for word in text.split()
        if word.strip() and word.lower() not in STOPWORDS
    ]
    return [w for w in words if w]


def text_to_gloss(text: str) -> tuple[list[str], str]:
    if not text:
        return [], "rule-based"

    tokens = _try_text_to_sign_tokens(text)
    if tokens:
        return tokens, "sign-language-translator"

    # Secondary fallback: check if the package provides a model interface.
    get_model = getattr(slt, "get_model", None)
    if callable(get_model):
        try:
            model = get_model("text-to-sign/transformer-based")
            out = model.translate(text, source_lang="en", target_lang="isl")
            normalized = _normalize_tokens(out)
            if normalized:
                return normalized, "sign-language-translator"
        except Exception:
            pass

    # Final fallback: LLM, then deterministic tokenization.
    llm_tokens = llm_to_gloss(text)
    if llm_tokens:
        return _normalize_tokens(llm_tokens), "llm"

    return _fallback_rule_based(text), "rule-based"


def gloss_to_text(gloss: list[str]) -> str:
    if not gloss:
        return ""

    to_text = getattr(slt, "sign_tokens_to_text", None)
    if callable(to_text):
        try:
            out = to_text(gloss, language="en")
            if isinstance(out, str) and out.strip():
                return out.strip()
        except Exception:
            pass

    words = [token.replace("_", " ").lower() for token in gloss if token.strip()]
    sentence = " ".join(words).strip()
    if not sentence:
        return ""
    return sentence[0].upper() + sentence[1:] + ("" if sentence.endswith(".") else ".")
