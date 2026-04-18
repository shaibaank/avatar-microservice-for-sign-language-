from __future__ import annotations

import base64
import json
from pathlib import Path
from typing import Any

from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from .pose_processor import HolisticProcessor


app = FastAPI(title="RPM Live Avatar Server", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

processor: HolisticProcessor | None = None


def get_processor() -> HolisticProcessor:
    global processor
    if processor is None:
        processor = HolisticProcessor()
    return processor


@app.get("/health")
async def health_check() -> dict[str, str]:
    return {"status": "ok"}


def _decode_text_frame(raw_text: str) -> bytes | None:
    try:
        payload: dict[str, Any] = json.loads(raw_text)
    except json.JSONDecodeError:
        return None

    if payload.get("type") != "frame":
        return None

    data_url_or_base64 = payload.get("data")
    if not isinstance(data_url_or_base64, str):
        return None

    if "," in data_url_or_base64:
        _, data_url_or_base64 = data_url_or_base64.split(",", maxsplit=1)

    try:
        return base64.b64decode(data_url_or_base64)
    except (ValueError, TypeError):
        return None


@app.websocket("/ws/pose")
async def websocket_pose(websocket: WebSocket) -> None:
    await websocket.accept()
    try:
        while True:
            message = await websocket.receive()
            frame_bytes: bytes | None = None

            if message.get("bytes") is not None:
                frame_bytes = message["bytes"]
            elif message.get("text") is not None:
                frame_bytes = _decode_text_frame(message["text"])

            if not frame_bytes:
                continue

            packet = get_processor().process_jpeg(frame_bytes)
            if packet is not None:
                await websocket.send_json(packet)
    except WebSocketDisconnect:
        return
    except Exception as exc:  # pragma: no cover - defensive path for live streams
        await websocket.send_json({"type": "error", "message": str(exc)})
        await websocket.close(code=1011)


@app.on_event("shutdown")
def shutdown_event() -> None:
    if processor is not None:
        processor.close()


project_root = Path(__file__).resolve().parents[2]
frontend_dir = project_root / "frontend"
if frontend_dir.exists():
    app.mount("/", StaticFiles(directory=str(frontend_dir), html=True), name="frontend")