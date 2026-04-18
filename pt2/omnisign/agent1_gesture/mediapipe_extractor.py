from __future__ import annotations

from typing import Iterable

import cv2
import mediapipe as mp
import numpy as np


class MediaPipeLandmarkExtractor:
    """Extracts and normalizes 21 hand landmarks as a flattened 42-float vector."""

    def __init__(self, max_hands: int = 1, static_image_mode: bool = False) -> None:
        self._hands = mp.solutions.hands.Hands(
            static_image_mode=static_image_mode,
            max_num_hands=max_hands,
            min_detection_confidence=0.5,
            min_tracking_confidence=0.5,
        )

    def extract_from_bgr_frame(self, frame: np.ndarray) -> list[float] | None:
        rgb = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
        result = self._hands.process(rgb)
        if not result.multi_hand_landmarks:
            return None

        hand = result.multi_hand_landmarks[0]
        points = [[lm.x, lm.y] for lm in hand.landmark]
        return normalize_landmarks(points)

    def close(self) -> None:
        self._hands.close()


def normalize_landmarks(points: Iterable[Iterable[float]]) -> list[float]:
    arr = np.array(list(points), dtype=np.float32)
    if arr.shape != (21, 2):
        raise ValueError(f"Expected landmark shape (21,2), got {arr.shape}")

    # Translate by wrist and scale by max distance so the vector is camera-size invariant.
    origin = arr[0]
    shifted = arr - origin
    max_norm = np.max(np.linalg.norm(shifted, axis=1))
    if max_norm > 0:
        shifted /= max_norm

    return shifted.flatten().astype(float).tolist()
