import * as THREE from "https://unpkg.com/three@0.161.0/build/three.module.js";
import { GLTFLoader } from "https://unpkg.com/three@0.161.0/examples/jsm/loaders/GLTFLoader.js";
import { OrbitControls } from "https://unpkg.com/three@0.161.0/examples/jsm/controls/OrbitControls.js";

const { FaceLandmarker, FilesetResolver } = window.vision ?? {};

const BODY_SEGMENTS = [
  { aliases: ["spine", "spine1", "spine2"], start: "midHip", end: "midShoulder", smooth: 0.2 },
  { aliases: ["neck", "head"], start: "midShoulder", end: "nose", smooth: 0.25 },
  { aliases: ["leftarm", "leftupperarm", "leftshoulder"], start: "pose:11", end: "pose:13", smooth: 0.25 },
  { aliases: ["leftforearm", "leftlowerarm"], start: "pose:13", end: "pose:15", smooth: 0.28 },
  { aliases: ["rightarm", "rightupperarm", "rightshoulder"], start: "pose:12", end: "pose:14", smooth: 0.25 },
  { aliases: ["rightforearm", "rightlowerarm"], start: "pose:14", end: "pose:16", smooth: 0.28 },
  { aliases: ["leftupleg", "leftthigh"], start: "pose:23", end: "pose:25", smooth: 0.2 },
  { aliases: ["leftleg", "leftshin", "leftcalf"], start: "pose:25", end: "pose:27", smooth: 0.2 },
  { aliases: ["rightupleg", "rightthigh"], start: "pose:24", end: "pose:26", smooth: 0.2 },
  { aliases: ["rightleg", "rightshin", "rightcalf"], start: "pose:26", end: "pose:28", smooth: 0.2 },
];

const HAND_FINGER_LANDMARKS = {
  thumb: [1, 2, 4],
  index: [5, 6, 8],
  middle: [9, 10, 12],
  ring: [13, 14, 16],
  pinky: [17, 18, 20],
};

const HAND_ROOT_ALIASES = {
  left: ["lefthand", "leftwrist"],
  right: ["righthand", "rightwrist"],
};

const HAND_BONE_ALIASES = {
  left: {
    thumb: ["lefthandthumb1", "lefthandthumb2", "lefthandthumb3"],
    index: ["lefthandindex1", "lefthandindex2", "lefthandindex3"],
    middle: ["lefthandmiddle1", "lefthandmiddle2", "lefthandmiddle3"],
    ring: ["lefthandring1", "lefthandring2", "lefthandring3"],
    pinky: ["lefthandpinky1", "lefthandpinky2", "lefthandpinky3"],
  },
  right: {
    thumb: ["righthandthumb1", "righthandthumb2", "righthandthumb3"],
    index: ["righthandindex1", "righthandindex2", "righthandindex3"],
    middle: ["righthandmiddle1", "righthandmiddle2", "righthandmiddle3"],
    ring: ["righthandring1", "righthandring2", "righthandring3"],
    pinky: ["righthandpinky1", "righthandpinky2", "righthandpinky3"],
  },
};

const BLENDSHAPE_ALIASES = {
  eyeblinkleft: ["eyeblinkl"],
  eyeblinkright: ["eyeblinkr"],
  eyesquintleft: ["eyesquintl"],
  eyesquintright: ["eyesquintr"],
  browouterupleft: ["browouterupl"],
  browouterupright: ["browouterupr"],
  mouthsmileleft: ["mouthsmilel"],
  mouthsmileright: ["mouthsmiler"],
  mouthfrownleft: ["mouthfrownl"],
  mouthfrownright: ["mouthfrownr"],
};

const dom = {
  canvas: document.getElementById("sceneCanvas"),
  video: document.getElementById("webcamVideo"),
  metrics: document.getElementById("metricsText"),
  avatarUrl: document.getElementById("avatarUrl"),
  poseWsUrl: document.getElementById("poseWsUrl"),
  loadAvatarBtn: document.getElementById("loadAvatarBtn"),
  startCameraBtn: document.getElementById("startCameraBtn"),
  connectPoseBtn: document.getElementById("connectPoseBtn"),
  startTrackingBtn: document.getElementById("startTrackingBtn"),
  stopTrackingBtn: document.getElementById("stopTrackingBtn"),
  status: {
    camera: document.getElementById("statusCamera"),
    face: document.getElementById("statusFace"),
    pose: document.getElementById("statusPose"),
    avatar: document.getElementById("statusAvatar"),
  },
};

const state = {
  renderer: null,
  scene: null,
  camera: null,
  controls: null,
  avatarRoot: null,
  faceLandmarker: null,
  cameraStream: null,
  poseSocket: null,
  poseSendTimer: null,
  trackingEnabled: false,
  awaitingPoseReply: false,
  awaitingPoseSinceMs: 0,
  latestPose: null,
  posePacketCount: 0,
  poseSentFrames: 0,
  poseLatencyMs: -1,
  morphMap: new Map(),
  allMorphRefs: [],
  boneIndex: new Map(),
  boneRest: new Map(),
  frameCount: 0,
  fps: 0,
  lastFpsSampleMs: performance.now(),
  lastMetricsUpdateMs: 0,
  faceBlendshapeCount: 0,
};

const poseFrameCanvas = document.createElement("canvas");
poseFrameCanvas.width = 320;
poseFrameCanvas.height = 240;
const poseFrameCtx = poseFrameCanvas.getContext("2d", { alpha: false });

const axisX = new THREE.Vector3(1, 0, 0);
const axisZ = new THREE.Vector3(0, 0, 1);

initialize();

function initialize() {
  initializeDefaultPoseSocketUrl();
  initializeScene();
  wireUI();
  animate();
}

function initializeDefaultPoseSocketUrl() {
  if (!dom.poseWsUrl) {
    return;
  }

  const wsProtocol = window.location.protocol === "https:" ? "wss:" : "ws:";
  dom.poseWsUrl.value = `${wsProtocol}//${window.location.host}/ws/pose`;
}

function wireUI() {
  dom.loadAvatarBtn.addEventListener("click", async () => {
    await loadAvatarFromInput();
  });

  dom.startCameraBtn.addEventListener("click", async () => {
    await startCamera();
  });

  dom.connectPoseBtn.addEventListener("click", () => {
    connectPoseSocket();
  });

  dom.startTrackingBtn.addEventListener("click", async () => {
    await startTracking();
  });

  dom.stopTrackingBtn.addEventListener("click", () => {
    stopTracking();
  });

  window.addEventListener("resize", onResize);
}

function initializeScene() {
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0x08161d, 3.8, 16);

  const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 100);
  camera.position.set(0, 1.45, 2.8);

  const renderer = new THREE.WebGLRenderer({
    canvas: dom.canvas,
    antialias: true,
    alpha: true,
    powerPreference: "high-performance",
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.02;

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(0, 1.25, 0);
  controls.enableDamping = true;
  controls.minDistance = 1.3;
  controls.maxDistance = 4.8;
  controls.maxPolarAngle = Math.PI * 0.49;

  const hemi = new THREE.HemisphereLight(0xb6e6ff, 0x152d36, 1.0);
  scene.add(hemi);

  const key = new THREE.DirectionalLight(0xfff1ca, 1.2);
  key.position.set(2.6, 3.2, 2.4);
  scene.add(key);

  const fill = new THREE.DirectionalLight(0x74d7f0, 0.55);
  fill.position.set(-2.8, 1.8, -2.0);
  scene.add(fill);

  const floor = new THREE.Mesh(
    new THREE.CircleGeometry(4.3, 64),
    new THREE.MeshStandardMaterial({
      color: 0x091920,
      roughness: 0.92,
      metalness: 0.05,
      transparent: true,
      opacity: 0.95,
    })
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -1.02;
  scene.add(floor);

  state.scene = scene;
  state.camera = camera;
  state.renderer = renderer;
  state.controls = controls;

  onResize();
}

function onResize() {
  if (!state.renderer || !state.camera) {
    return;
  }

  const rect = dom.canvas.getBoundingClientRect();
  const width = Math.max(1, Math.floor(rect.width));
  const height = Math.max(1, Math.floor(rect.height));
  state.camera.aspect = width / height;
  state.camera.updateProjectionMatrix();
  state.renderer.setSize(width, height, false);
}

async function loadAvatarFromInput() {
  const url = dom.avatarUrl.value.trim();
  if (!url) {
    setStatus("avatar", "Avatar: paste a .glb URL first", "warn");
    return;
  }

  setStatus("avatar", "Avatar: loading...", "warn");

  try {
    const loader = new GLTFLoader();
    const gltf = await loader.loadAsync(url);

    if (state.avatarRoot) {
      state.scene.remove(state.avatarRoot);
    }

    state.avatarRoot = gltf.scene;
    state.avatarRoot.position.set(0, -1.02, 0);

    state.avatarRoot.traverse((node) => {
      if (node.isMesh) {
        node.frustumCulled = false;
      }
    });

    state.scene.add(state.avatarRoot);

    indexAvatarBones();
    bindAvatarMorphTargets();
    captureRestPose();
    frameCameraToAvatar();

    setStatus("avatar", `Avatar: loaded (${state.boneIndex.size} bones)`, "online");
  } catch (error) {
    setStatus("avatar", "Avatar: load failed", "warn");
    console.error(error);
  }
}

function frameCameraToAvatar() {
  if (!state.avatarRoot || !state.controls || !state.camera) {
    return;
  }

  const box = new THREE.Box3().setFromObject(state.avatarRoot);
  const center = box.getCenter(new THREE.Vector3());
  const size = box.getSize(new THREE.Vector3()).length();

  state.controls.target.copy(center);
  state.camera.position.set(
    center.x + size * 0.12,
    center.y + size * 0.13,
    center.z + size * 0.34
  );
  state.controls.update();
}

function indexAvatarBones() {
  state.boneIndex.clear();
  if (!state.avatarRoot) {
    return;
  }

  state.avatarRoot.traverse((node) => {
    if (!node.isBone) {
      return;
    }

    state.boneIndex.set(normalizeToken(node.name), node);
  });
}

function bindAvatarMorphTargets() {
  state.morphMap.clear();
  state.allMorphRefs = [];

  if (!state.avatarRoot) {
    return;
  }

  state.avatarRoot.traverse((node) => {
    if (!node.isMesh || !node.morphTargetDictionary || !node.morphTargetInfluences) {
      return;
    }

    for (const [name, index] of Object.entries(node.morphTargetDictionary)) {
      const normalized = normalizeToken(name);
      const ref = { influences: node.morphTargetInfluences, index };
      if (!state.morphMap.has(normalized)) {
        state.morphMap.set(normalized, []);
      }
      state.morphMap.get(normalized).push(ref);
      state.allMorphRefs.push(ref);
    }
  });
}

function captureRestPose() {
  state.boneRest.clear();
  if (!state.avatarRoot) {
    return;
  }

  state.avatarRoot.updateMatrixWorld(true);

  for (const [normalizedName, bone] of state.boneIndex.entries()) {
    const restWorldQuat = bone.getWorldQuaternion(new THREE.Quaternion());

    let restDirWorld = new THREE.Vector3(0, 1, 0)
      .applyQuaternion(restWorldQuat)
      .normalize();

    const childBone = bone.children.find((child) => child.isBone);
    if (childBone) {
      const bonePos = bone.getWorldPosition(new THREE.Vector3());
      const childPos = childBone.getWorldPosition(new THREE.Vector3());
      const childDir = childPos.sub(bonePos);
      if (childDir.lengthSq() > 1e-7) {
        restDirWorld = childDir.normalize();
      }
    }

    state.boneRest.set(normalizedName, {
      restWorldQuat,
      restDirWorld,
      baseLocalQuat: bone.quaternion.clone(),
    });
  }
}

async function startCamera() {
  if (state.cameraStream) {
    setStatus("camera", "Camera: already active", "online");
    return;
  }

  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: "user",
        width: { ideal: 1280 },
        height: { ideal: 720 },
      },
      audio: false,
    });

    dom.video.srcObject = stream;
    await dom.video.play();
    state.cameraStream = stream;
    setStatus("camera", "Camera: live", "online");
  } catch (error) {
    setStatus("camera", "Camera: permission denied/error", "warn");
    console.error(error);
  }
}

async function initializeFaceLandmarker() {
  if (state.faceLandmarker) {
    return;
  }

  if (!FaceLandmarker || !FilesetResolver) {
    setStatus("face", "Face: tasks-vision not loaded", "warn");
    return;
  }

  setStatus("face", "Face: loading model...", "warn");
  const vision = await FilesetResolver.forVisionTasks(
    "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm"
  );

  state.faceLandmarker = await FaceLandmarker.createFromOptions(vision, {
    baseOptions: {
      modelAssetPath:
        "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task",
    },
    outputFaceBlendshapes: true,
    runningMode: "VIDEO",
    numFaces: 1,
  });

  setStatus("face", "Face: model ready", "online");
}

function connectPoseSocket() {
  const wsUrl = dom.poseWsUrl.value.trim();
  if (!wsUrl) {
    setStatus("pose", "Pose: invalid URL", "warn");
    return;
  }

  if (state.poseSocket) {
    state.poseSocket.close();
    state.poseSocket = null;
  }

  setStatus("pose", "Pose: connecting...", "warn");

  const socket = new WebSocket(wsUrl);
  socket.binaryType = "arraybuffer";

  socket.onopen = () => {
    state.poseSocket = socket;
    setStatus("pose", "Pose: connected", "online");
  };

  socket.onmessage = (event) => {
    state.awaitingPoseReply = false;

    const packet = parseSocketPayload(event.data);
    if (!packet || packet.type !== "pose") {
      return;
    }

    state.latestPose = packet;
    state.posePacketCount += 1;
    if (typeof packet.timestamp_ms === "number") {
      state.poseLatencyMs = Date.now() - packet.timestamp_ms;
    }
  };

  socket.onerror = () => {
    setStatus("pose", "Pose: websocket error", "warn");
  };

  socket.onclose = () => {
    if (state.poseSocket === socket) {
      state.poseSocket = null;
    }
    setStatus("pose", "Pose: disconnected", "warn");
  };
}

async function startTracking() {
  await startCamera();
  await initializeFaceLandmarker();

  if (!state.poseSocket || state.poseSocket.readyState !== WebSocket.OPEN) {
    connectPoseSocket();
  }

  state.trackingEnabled = true;
  ensurePoseStreaming();
  setStatus("face", "Face: tracking", "online");
}

function stopTracking() {
  state.trackingEnabled = false;
  state.awaitingPoseReply = false;
  if (state.poseSendTimer) {
    clearInterval(state.poseSendTimer);
    state.poseSendTimer = null;
  }
  setStatus("face", "Face: paused", "warn");
}

function ensurePoseStreaming() {
  if (state.poseSendTimer) {
    return;
  }

  state.poseSendTimer = window.setInterval(sendFrameForPose, 85);
}

function sendFrameForPose() {
  if (!state.trackingEnabled) {
    return;
  }

  if (!state.poseSocket || state.poseSocket.readyState !== WebSocket.OPEN) {
    return;
  }

  if (!poseFrameCtx || dom.video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) {
    return;
  }

  if (state.awaitingPoseReply) {
    return;
  }

  state.awaitingPoseReply = true;
  state.awaitingPoseSinceMs = performance.now();

  poseFrameCtx.drawImage(dom.video, 0, 0, poseFrameCanvas.width, poseFrameCanvas.height);
  poseFrameCanvas.toBlob(
    async (blob) => {
      if (!blob) {
        state.awaitingPoseReply = false;
        return;
      }

      try {
        const payload = await blob.arrayBuffer();
        if (state.poseSocket && state.poseSocket.readyState === WebSocket.OPEN) {
          state.poseSocket.send(payload);
          state.poseSentFrames += 1;
        } else {
          state.awaitingPoseReply = false;
        }
      } catch (error) {
        state.awaitingPoseReply = false;
        console.error(error);
      }
    },
    "image/jpeg",
    0.68
  );
}

function animate() {
  requestAnimationFrame(animate);

  const now = performance.now();
  if (state.awaitingPoseReply && now - state.awaitingPoseSinceMs > 650) {
    state.awaitingPoseReply = false;
  }

  if (state.trackingEnabled) {
    runFaceFrame(now);
    if (state.latestPose) {
      applyPoseToAvatar(state.latestPose);
    }
  }

  if (state.controls) {
    state.controls.update();
  }

  if (state.renderer && state.scene && state.camera) {
    state.renderer.render(state.scene, state.camera);
  }

  updateMetrics(now);
}

function runFaceFrame(nowMs) {
  if (!state.faceLandmarker || dom.video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) {
    return;
  }

  const result = state.faceLandmarker.detectForVideo(dom.video, nowMs);
  const blendshapeSet = result?.faceBlendshapes?.[0]?.categories;
  if (!blendshapeSet || !blendshapeSet.length) {
    return;
  }

  state.faceBlendshapeCount = blendshapeSet.length;
  applyFaceBlendshapes(blendshapeSet);
}

function applyFaceBlendshapes(blendshapes) {
  if (!blendshapes.length || state.morphMap.size === 0) {
    return;
  }

  for (const ref of state.allMorphRefs) {
    ref.influences[ref.index] *= 0.75;
  }

  for (const shape of blendshapes) {
    const score = clamp(shape.score, 0, 1);
    if (score < 0.01) {
      continue;
    }

    const normalized = normalizeToken(shape.categoryName);
    const aliases = [normalized, ...(BLENDSHAPE_ALIASES[normalized] ?? [])];

    let refs = null;
    for (const alias of aliases) {
      if (state.morphMap.has(alias)) {
        refs = state.morphMap.get(alias);
        break;
      }
    }

    if (!refs) {
      continue;
    }

    for (const ref of refs) {
      ref.influences[ref.index] = Math.max(ref.influences[ref.index], score);
    }
  }
}

function applyPoseToAvatar(packet) {
  if (!state.avatarRoot || !packet.pose_landmarks?.length) {
    return;
  }

  state.avatarRoot.updateMatrixWorld(true);

  for (const segment of BODY_SEGMENTS) {
    const from = resolvePosePoint(packet, segment.start);
    const to = resolvePosePoint(packet, segment.end);
    if (!from || !to) {
      continue;
    }
    applyBoneDirection(segment.aliases, from, to, segment.smooth ?? 0.24);
  }

  if (packet.left_hand_landmarks?.length) {
    applyHandPose("left", packet.left_hand_landmarks);
  }
  if (packet.right_hand_landmarks?.length) {
    applyHandPose("right", packet.right_hand_landmarks);
  }
}

function resolvePosePoint(packet, ref) {
  const pose = packet.pose_landmarks;

  if (typeof ref === "string" && ref.startsWith("pose:")) {
    const index = Number(ref.slice(5));
    if (!Number.isFinite(index) || !pose[index]) {
      return null;
    }
    return mediaPipePointToVector(pose[index]);
  }

  if (ref === "nose") {
    return pose[0] ? mediaPipePointToVector(pose[0]) : null;
  }

  if (ref === "midHip") {
    return averageLandmarkVectors(pose[23], pose[24]);
  }

  if (ref === "midShoulder") {
    return averageLandmarkVectors(pose[11], pose[12]);
  }

  return null;
}

function applyHandPose(side, handLandmarks) {
  const wrist = mediaPipePointToVector(handLandmarks[0]);
  const middleMcp = mediaPipePointToVector(handLandmarks[9]);
  if (wrist && middleMcp) {
    applyBoneDirection(HAND_ROOT_ALIASES[side], wrist, middleMcp, 0.3);
  }

  for (const fingerName of Object.keys(HAND_FINGER_LANDMARKS)) {
    const curl = computeFingerCurl(handLandmarks, HAND_FINGER_LANDMARKS[fingerName]);
    applyFingerCurl(side, fingerName, curl);
  }
}

function computeFingerCurl(handLandmarks, [a, b, c]) {
  const pa = mediaPipePointToVector(handLandmarks[a]);
  const pb = mediaPipePointToVector(handLandmarks[b]);
  const pc = mediaPipePointToVector(handLandmarks[c]);

  if (!pa || !pb || !pc) {
    return 0;
  }

  const v1 = pa.clone().sub(pb).normalize();
  const v2 = pc.clone().sub(pb).normalize();
  const angle = v1.angleTo(v2);

  return clamp((Math.PI - angle) / 2.2, 0, 1);
}

function applyFingerCurl(side, fingerName, curlAmount) {
  const fingerBones = HAND_BONE_ALIASES[side][fingerName];
  if (!fingerBones) {
    return;
  }

  const sideSign = side === "left" ? 1 : -1;
  const axis = fingerName === "thumb" ? axisZ : axisX;
  const baseStrength = fingerName === "thumb" ? 0.85 : 1.18;
  const jointStrengths = [0.7, 1.0, 0.86];

  fingerBones.forEach((alias, index) => {
    const bone = resolveBoneByAliases([alias]);
    if (!bone) {
      return;
    }

    const rest = state.boneRest.get(normalizeToken(bone.name));
    if (!rest) {
      return;
    }

    const rotation = new THREE.Quaternion().setFromAxisAngle(
      axis,
      sideSign * curlAmount * baseStrength * jointStrengths[index]
    );

    const targetQuat = rest.baseLocalQuat.clone().multiply(rotation);
    bone.quaternion.slerp(targetQuat, 0.32);
  });
}

function applyBoneDirection(aliases, from, to, smooth) {
  const bone = resolveBoneByAliases(aliases);
  if (!bone) {
    return;
  }

  const rest = state.boneRest.get(normalizeToken(bone.name));
  if (!rest) {
    return;
  }

  const direction = to.clone().sub(from);
  if (direction.lengthSq() < 1e-8) {
    return;
  }
  direction.normalize();

  const correction = new THREE.Quaternion().setFromUnitVectors(rest.restDirWorld, direction);
  const desiredWorld = correction.multiply(rest.restWorldQuat.clone());

  const parentWorldQuat = new THREE.Quaternion();
  if (bone.parent) {
    bone.parent.getWorldQuaternion(parentWorldQuat);
  } else {
    parentWorldQuat.identity();
  }

  const desiredLocal = parentWorldQuat.invert().multiply(desiredWorld);
  bone.quaternion.slerp(desiredLocal, smooth);
}

function resolveBoneByAliases(aliases) {
  for (const alias of aliases) {
    const normalizedAlias = normalizeToken(alias);
    if (state.boneIndex.has(normalizedAlias)) {
      return state.boneIndex.get(normalizedAlias);
    }
  }

  for (const alias of aliases) {
    const normalizedAlias = normalizeToken(alias);
    for (const [name, bone] of state.boneIndex.entries()) {
      if (name.includes(normalizedAlias)) {
        return bone;
      }
    }
  }

  return null;
}

function mediaPipePointToVector(landmark) {
  if (!landmark) {
    return null;
  }

  return new THREE.Vector3(
    -(Number(landmark.x) - 0.5),
    -(Number(landmark.y) - 0.5),
    -Number(landmark.z)
  );
}

function averageLandmarkVectors(a, b) {
  const va = mediaPipePointToVector(a);
  const vb = mediaPipePointToVector(b);
  if (!va || !vb) {
    return null;
  }
  return va.add(vb).multiplyScalar(0.5);
}

function parseSocketPayload(payload) {
  if (typeof payload === "string") {
    try {
      return JSON.parse(payload);
    } catch (_error) {
      return null;
    }
  }

  if (payload && typeof payload === "object") {
    return payload;
  }

  return null;
}

function updateMetrics(nowMs) {
  state.frameCount += 1;
  const fpsWindowMs = nowMs - state.lastFpsSampleMs;
  if (fpsWindowMs >= 1000) {
    state.fps = Math.round((state.frameCount * 1000) / fpsWindowMs);
    state.frameCount = 0;
    state.lastFpsSampleMs = nowMs;
  }

  if (nowMs - state.lastMetricsUpdateMs < 260) {
    return;
  }
  state.lastMetricsUpdateMs = nowMs;

  const poseOpen = !!state.poseSocket && state.poseSocket.readyState === WebSocket.OPEN;
  const lines = [
    `FPS: ${state.fps}`,
    `Tracking: ${state.trackingEnabled ? "on" : "off"}`,
    `Face blendshapes/frame: ${state.faceBlendshapeCount}`,
    `Pose socket: ${poseOpen ? "open" : "closed"}`,
    `Pose frames sent: ${state.poseSentFrames}`,
    `Pose packets recv: ${state.posePacketCount}`,
    `Pose latency: ${state.poseLatencyMs >= 0 ? `${state.poseLatencyMs} ms` : "n/a"}`,
    `Avatar bones indexed: ${state.boneIndex.size}`,
    `Morph channels indexed: ${state.morphMap.size}`,
  ];

  dom.metrics.textContent = lines.join("\n");
}

function setStatus(target, label, tone = "idle") {
  const element = dom.status[target];
  if (!element) {
    return;
  }

  element.textContent = label;
  element.classList.remove("online", "warn");
  if (tone === "online") {
    element.classList.add("online");
  }
  if (tone === "warn") {
    element.classList.add("warn");
  }
}

function normalizeToken(value) {
  return String(value)
    .toLowerCase()
    .replace(/mixamorig/g, "")
    .replace(/[^a-z0-9]/g, "");
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}