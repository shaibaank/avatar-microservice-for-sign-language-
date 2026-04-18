# OmniSign

OmniSign is a four-agent modular system for real-time sign-language translation, built in `C:\Users\shaib\OneDrive\Desktop\archcbit\pt2\omnisign`.

## Exact External Sources Used

1. `aju22/Real-Time-ISL-Translation` (clone)
- Take: model weights (`model.h5`), landmark pipeline reference, class labels
- Export ONNX and place in `agent1_gesture/model/landmark_dnn.onnx`
- Place labels in `agent1_gesture/model/class_labels.json`

2. `sign-language-translator` (pip package)
- Install only via pip
- Use only import in `agent2_syntax/gloss_mapper.py`

3. `luisalvesmartins/signlanguageavatar` (clone)
- Reference only: gloss-to-clip mapping format and animation timing behavior
- Rewritten renderer logic in `frontend/src/components/AvatarRenderer.jsx`

4. ReadyPlayerMe (download)
- Add one avatar file at `frontend/public/avatar/signer.glb`

## Project Layout

- `orchestrator/`: FastAPI gateway on port 8000
- `agent1_gesture/`: landmarks to gloss on port 8001
- `agent2_syntax/`: text/gloss bridge on port 8002
- `agent3_signer/`: gloss to clip sequence on port 8003
- `frontend/`: React + Vite PWA on port 5173

## One-Time Source Setup (PowerShell)

From `C:\Users\shaib\OneDrive\Desktop\archcbit\pt2\omnisign`:

```powershell
.\scripts\setup_sources.ps1
```

If you want a quick pass first (clone + labels + `sign-language-translator` only):

```powershell
.\scripts\setup_sources.ps1 -SkipModelExport
```

This does:
- Clone `aju22/Real-Time-ISL-Translation`
- Clone `luisalvesmartins/signlanguageavatar`
- Install `sign-language-translator` via pip
- Export/copy `landmark_dnn.onnx` and `class_labels.json`

## Manual ONNX Export Command

If you ran with `-SkipModelExport`, run this later:

```powershell
cd .\temp\Real-Time-ISL-Translation
C:/Users/shaib/AppData/Local/Programs/Python/Python312/python.exe -m pip install tensorflow tf2onnx tf_keras
$env:TF_USE_LEGACY_KERAS='1'
C:/Users/shaib/AppData/Local/Programs/Python/Python312/python.exe -c "import tensorflow as tf; import tf2onnx; model=tf.keras.models.load_model('models/lstm_v3/isl_model.h5', compile=False); spec=(tf.TensorSpec((None,30,150), tf.float32, name='input'),); tf2onnx.convert.from_keras(model,input_signature=spec,opset=13,output_path='landmark_dnn.onnx')"
Remove-Item Env:TF_USE_LEGACY_KERAS
Copy-Item .\landmark_dnn.onnx ..\..\agent1_gesture\model\landmark_dnn.onnx -Force
```

## Run With Docker Compose

```powershell
docker compose up --build
```

Open frontend at `http://localhost:5173`.

## Local Agent Run (without Docker)

Open separate terminals and run:

```powershell
# Orchestrator
cd orchestrator
pip install -r requirements.txt
uvicorn main:app --host 0.0.0.0 --port 8000 --reload

# Agent 1
cd ..\agent1_gesture
pip install -r requirements.txt
uvicorn main:app --host 0.0.0.0 --port 8001

# Agent 2
cd ..\agent2_syntax
pip install -r requirements.txt
uvicorn main:app --host 0.0.0.0 --port 8002

# Agent 3
cd ..\agent3_signer
pip install -r requirements.txt
uvicorn main:app --host 0.0.0.0 --port 8003

# Frontend
cd ..\frontend
npm install
npm run dev -- --host 0.0.0.0 --port 5173
```

## Notes

- Agent 1 uses CPU ONNX Runtime and returns buffering status until enough frames are collected.
- Agent 2 uses `sign-language-translator` first, then optional Ollama fallback.
- Agent 3 is data-driven via `agent3_signer/data/gloss_to_clip.json`.
