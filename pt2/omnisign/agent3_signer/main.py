from fastapi import FastAPI

from clip_mapper import get_animation_sequence

app = FastAPI(title="Agent 3 - Neural Signer", version="1.0.0")


@app.post("/get-clips")
async def get_clips(payload: dict) -> dict:
    gloss = payload.get("gloss", [])
    if not isinstance(gloss, list):
        gloss = []
    clips = get_animation_sequence([str(token) for token in gloss])
    return {"clips": clips, "count": len(clips)}


@app.get("/health")
async def health() -> dict[str, str]:
    return {"status": "ok"}
