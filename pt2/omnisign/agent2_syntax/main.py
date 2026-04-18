from fastapi import FastAPI

from gloss_mapper import gloss_to_text, text_to_gloss

app = FastAPI(title="Agent 2 - Syntax Bridge", version="1.0.0")


@app.post("/text-to-gloss")
async def text_to_gloss_endpoint(payload: dict) -> dict:
    text = str(payload.get("text", "")).strip()
    gloss, method = text_to_gloss(text)
    return {"gloss": gloss, "method": method, "original": text}


@app.post("/gloss-to-text")
async def gloss_to_text_endpoint(payload: dict) -> dict:
    gloss = payload.get("gloss", [])
    if not isinstance(gloss, list):
        gloss = []
    text = gloss_to_text([str(token) for token in gloss])
    return {"text": text, "gloss": gloss}


@app.get("/health")
async def health() -> dict[str, str]:
    return {"status": "ok"}
