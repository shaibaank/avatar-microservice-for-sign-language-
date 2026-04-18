from __future__ import annotations

import time
from pathlib import Path
from typing import Any
from urllib.request import urlretrieve


class HolisticProcessor:
    """Runs MediaPipe Holistic and returns JSON-serializable landmarks."""

    MODEL_URL = (
        "https://storage.googleapis.com/mediapipe-models/"
        "holistic_landmarker/holistic_landmarker/float16/1/holistic_landmarker.task"
    )

    def __init__(self) -> None:
        # Import heavy vision deps lazily to keep API startup fast.
        import cv2
        import mediapipe as mp
        import numpy as np

        self._cv2 = cv2
        self._mp = mp
        self._np = np

        model_path = self._ensure_model_asset()
        vision = self._mp.tasks.vision
        options = vision.HolisticLandmarkerOptions(
            base_options=self._mp.tasks.BaseOptions(model_asset_path=str(model_path)),
            running_mode=vision.RunningMode.IMAGE,
        )
        self._holistic = vision.HolisticLandmarker.create_from_options(options)

    @staticmethod
    def _ensure_model_asset() -> Path:
        project_root = Path(__file__).resolve().parents[2]
        models_dir = project_root / "models"
        models_dir.mkdir(parents=True, exist_ok=True)
        model_path = models_dir / "holistic_landmarker.task"

        if not model_path.exists() or model_path.stat().st_size == 0:
            urlretrieve(HolisticProcessor.MODEL_URL, str(model_path))

        return model_path

    @staticmethod
    def _serialize_landmarks(landmark_list: Any) -> list[dict[str, float]]:
        if landmark_list is None:
            return []

        if hasattr(landmark_list, "landmark"):
            source = landmark_list.landmark
        else:
            source = landmark_list

        serialized: list[dict[str, float]] = []
        for landmark in source:
            serialized.append(
                {
                    "x": float(landmark.x),
                    "y": float(landmark.y),
                    "z": float(landmark.z),
                    "visibility": float(getattr(landmark, "visibility", 1.0)),
                }
            )
        return serialized

    def process_jpeg(self, jpeg_bytes: bytes) -> dict[str, Any] | None:
        if not jpeg_bytes:
            return None

        frame_array = self._np.frombuffer(jpeg_bytes, dtype=self._np.uint8)
        frame_bgr = self._cv2.imdecode(frame_array, self._cv2.IMREAD_COLOR)
        if frame_bgr is None:
            return None

        frame_rgb = self._cv2.cvtColor(frame_bgr, self._cv2.COLOR_BGR2RGB)
        mp_image = self._mp.Image(image_format=self._mp.ImageFormat.SRGB, data=frame_rgb)
        results = self._holistic.detect(mp_image)

        pose_landmarks = results.pose_landmarks[0] if results.pose_landmarks else []
        left_hand_landmarks = (
            results.left_hand_landmarks[0] if results.left_hand_landmarks else []
        )
        right_hand_landmarks = (
            results.right_hand_landmarks[0] if results.right_hand_landmarks else []
        )

        return {
            "type": "pose",
            "timestamp_ms": int(time.time() * 1000),
            "pose_landmarks": self._serialize_landmarks(pose_landmarks),
            "left_hand_landmarks": self._serialize_landmarks(left_hand_landmarks),
            "right_hand_landmarks": self._serialize_landmarks(right_hand_landmarks),
        }

    def close(self) -> None:
        self._holistic.close()