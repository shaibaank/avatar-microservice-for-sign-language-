# RPM Live Avatar Stack (Fresh Build)

This project is a clean, from-scratch implementation of your requested stack:

1. Ready Player Me avatar (.glb with ARKit-like blendshapes)
2. Three.js renderer (browser)
3. MediaPipe Face Landmarker in browser (face blendshapes)
4. MediaPipe Holistic in Python (body + hand landmarks)
5. FastAPI + WebSocket glue

## Architecture

Webcam
  -> MediaPipe Face Landmarker (JS in browser) -> 52 face blendshape scores -> Three.js avatar morph targets
  -> JPEG video frames over WebSocket -> FastAPI -> MediaPipe Holistic (Python)
     -> Pose + hand landmarks -> WebSocket JSON -> Three.js bone animation

## Project Layout

- `backend/app/main.py` : FastAPI app, WebSocket endpoint, static frontend hosting
- `backend/app/pose_processor.py` : MediaPipe Holistic frame processing
- `backend/requirements.txt` : Python dependencies
- `frontend/index.html` : UI and app shell
- `frontend/app.js` : Three.js scene, face tracking, socket streaming, avatar rig driving
- `frontend/styles.css` : responsive UI styling

## Prerequisites

- Python 3.11 recommended (MediaPipe can be version-sensitive on newer Python versions)
- Webcam
- A Ready Player Me `.glb` avatar URL

## Install and Run

From this folder:

```powershell
cd backend
python -m pip install -r requirements.txt
python -m uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

Open:

- `http://127.0.0.1:8000`

Then in the UI:

1. Paste your Ready Player Me `.glb` URL.
2. Click **Load Avatar**.
3. Click **Start Webcam**.
4. Click **Connect Pose Socket**.
5. Click **Start Tracking**.

## Build Milestones Included

- Avatar loading in Three.js
- Face blendshape animation from MediaPipe Face Landmarker (browser)
- FastAPI + WebSocket pose backend
- Hand landmark streaming and basic finger curl animation
- Body landmark streaming and basic arm/spine/leg direction mapping

## Honest Gotchas

- Bone mapping quality depends on avatar rig naming and calibration.
- Hand and body mapping here is intentionally generic; expect per-avatar tuning.
- Sign-language quality requires a dedicated gesture model and temporal smoothing.
- For production accuracy, add a configurable bone mapping profile and filtering.

## Practical Next Step for Sign Pipeline

Layer pre-recorded sign clips (BVH/FBX/GLTF animations) and blend them with live capture:

- Live capture controls gross body/hand orientation.
- Sign clips provide linguistically consistent handshapes and transitions.