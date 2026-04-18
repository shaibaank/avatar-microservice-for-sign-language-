import json
import os
from pathlib import Path
from typing import Any

import numpy as np
import onnxruntime as ort
from fastapi import FastAPI

app = FastAPI(title="Agent 1 - Gesture to Text", version="1.0.0")

MODEL_PATH = Path(os.getenv("AGENT1_MODEL_PATH", "model/landmark_dnn.onnx"))
LABELS_PATH = Path(os.getenv("AGENT1_LABELS_PATH", "model/class_labels.json"))
WINDOW = int(os.getenv("AGENT1_WINDOW", "30"))
MIN_CONFIDENCE = float(os.getenv("AGENT1_MIN_CONFIDENCE", "0.75"))

session: ort.InferenceSession | None = None
input_name: str | None = None
feature_dim = 42
labels: list[str] | dict[str, str] = []
buffers: dict[str, list[list[float]]] = {}


@app.on_event("startup")
def load_runtime_assets() -> None:
    global session, input_name, feature_dim, labels

    if MODEL_PATH.exists():
        session = ort.InferenceSession(str(MODEL_PATH), providers=["CPUExecutionProvider"])
        model_input = session.get_inputs()[0]
        input_name = model_input.name

        model_shape = list(model_input.shape)
        if len(model_shape) >= 3 and isinstance(model_shape[-1], int):
            feature_dim = model_shape[-1]

    if LABELS_PATH.exists():
        raw = json.loads(LABELS_PATH.read_text(encoding="utf-8-sig"))
        if isinstance(raw, dict):
            labels = {str(k): str(v) for k, v in raw.items()}
        elif isinstance(raw, list):
            labels = [str(x) for x in raw]


def resolve_label(pred_idx: int) -> str:
    label = f"CLASS_{pred_idx}"
    if isinstance(labels, list) and 0 <= pred_idx < len(labels):
        label = labels[pred_idx]
    elif isinstance(labels, dict):
        label = labels.get(str(pred_idx), f"CLASS_{pred_idx}")

    return label.strip().upper().replace(" ", "_")


def normalize_logits_to_probs(logits: np.ndarray) -> np.ndarray:
    scores = np.asarray(logits).astype(np.float32).reshape(-1)
    if scores.size == 0:
        return scores

    # Some exported models emit logits, others probabilities.
    if np.any(scores < 0.0) or np.any(scores > 1.0) or not np.isclose(np.sum(scores), 1.0, atol=1e-2):
        shifted = scores - np.max(scores)
        exp_scores = np.exp(shifted)
        denom = np.sum(exp_scores)
        if denom == 0:
            return np.zeros_like(scores)
        return exp_scores / denom
    return scores


@app.post("/predict")
async def predict(payload: dict[str, Any]) -> dict[str, Any]:
    if session is None or input_name is None:
        return {"gloss": [], "status": "model_unavailable"}

    session_id = str(payload.get("session_id", "default"))
    landmarks = payload.get("landmarks")
    if not isinstance(landmarks, list):
        return {"gloss": [], "status": "invalid_payload", "reason": "landmarks must be a list"}

    if len(landmarks) == 0:
        return {"gloss": [], "status": "invalid_payload", "reason": "landmarks list is empty"}

    normalized = [float(v) for v in landmarks]
    if len(normalized) < feature_dim:
        normalized.extend([0.0] * (feature_dim - len(normalized)))
    elif len(normalized) > feature_dim:
        normalized = normalized[:feature_dim]

    buffers.setdefault(session_id, []).append(normalized)

    if len(buffers[session_id]) < WINDOW:
        return {"gloss": [], "status": "buffering", "buffer_size": len(buffers[session_id])}

    window_data = np.array(buffers[session_id][-WINDOW:], dtype=np.float32).reshape(1, WINDOW, feature_dim)
    buffers[session_id] = buffers[session_id][-WINDOW:]

    outputs = session.run(None, {input_name: window_data})
    probs = normalize_logits_to_probs(np.asarray(outputs[0]))

    pred_idx = int(np.argmax(probs)) if probs.size else -1
    confidence = float(np.max(probs)) if probs.size else 0.0

    if pred_idx < 0 or confidence < MIN_CONFIDENCE:
        return {"gloss": [], "status": "low_confidence", "confidence": confidence}

    predicted_label = resolve_label(pred_idx)
    return {"gloss": [predicted_label], "confidence": confidence, "status": "ok"}


@app.get("/health")
async def health() -> dict[str, str]:
    return {"status": "ok"}
