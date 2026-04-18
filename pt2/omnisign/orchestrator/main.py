import os
from typing import Any

import httpx
from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware

app = FastAPI(title="OmniSign Orchestrator", version="1.0.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

AGENT1_URL = os.getenv("AGENT1_URL", "http://localhost:8001")
AGENT2_URL = os.getenv("AGENT2_URL", "http://localhost:8002")
AGENT3_URL = os.getenv("AGENT3_URL", "http://localhost:8003")


async def post_json(client: httpx.AsyncClient, url: str, payload: dict[str, Any]) -> dict[str, Any]:
    response = await client.post(url, json=payload)
    response.raise_for_status()
    data = response.json()
    if not isinstance(data, dict):
        raise ValueError(f"Expected JSON object from {url}, got: {type(data)}")
    return data


@app.websocket("/ws/sign-to-text")
async def sign_to_text(ws: WebSocket) -> None:
    """Pipeline: landmarks -> gloss -> natural text."""
    await ws.accept()
    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            while True:
                data = await ws.receive_json()

                r1 = await post_json(client, f"{AGENT1_URL}/predict", data)
                gloss_tokens = r1.get("gloss", [])

                r2 = await post_json(client, f"{AGENT2_URL}/gloss-to-text", {"gloss": gloss_tokens})
                text = r2.get("text", "")

                await ws.send_json(
                    {
                        "type": "text",
                        "text": text,
                        "gloss": gloss_tokens,
                        "agent1": r1,
                        "agent2": r2,
                    }
                )
    except WebSocketDisconnect:
        return
    except Exception as exc:  # pragma: no cover - network/agent runtime failures
        await ws.send_json({"type": "error", "message": str(exc)})


@app.websocket("/ws/text-to-sign")
async def text_to_sign(ws: WebSocket) -> None:
    """Pipeline: text -> gloss -> clip sequence."""
    await ws.accept()
    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            while True:
                data = await ws.receive_json()

                r2 = await post_json(client, f"{AGENT2_URL}/text-to-gloss", data)
                gloss_sequence = r2.get("gloss", [])

                r3 = await post_json(client, f"{AGENT3_URL}/get-clips", {"gloss": gloss_sequence})
                clips = r3.get("clips", [])

                await ws.send_json(
                    {
                        "type": "animation",
                        "text": data.get("text", ""),
                        "gloss": gloss_sequence,
                        "clips": clips,
                        "agent2": r2,
                        "agent3": r3,
                    }
                )
    except WebSocketDisconnect:
        return
    except Exception as exc:  # pragma: no cover - network/agent runtime failures
        await ws.send_json({"type": "error", "message": str(exc)})


@app.get("/health")
async def health() -> dict[str, str]:
    return {"status": "ok"}
