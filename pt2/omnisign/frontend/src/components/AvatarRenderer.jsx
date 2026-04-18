import { useEffect, useRef } from "react";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

const NMM_MORPH_MAP = {
  brow_raise: "browInnerUp",
  brow_furrow: "browDownLeft",
  smile: "mouthSmileLeft",
  mouth_open: "jawOpen"
};

function applyNmmToMorphTargets(root, nmm) {
  root.traverse((node) => {
    if (!node.morphTargetDictionary || !node.morphTargetInfluences) {
      return;
    }

    Object.entries(nmm || {}).forEach(([nmmKey, rawWeight]) => {
      const morphName = NMM_MORPH_MAP[nmmKey];
      if (!morphName) {
        return;
      }
      const index = node.morphTargetDictionary[morphName];
      if (index !== undefined) {
        node.morphTargetInfluences[index] = Number(rawWeight);
      }
    });
  });
}

function applyHeadPose(root, nmm) {
  const head = root.getObjectByName("Head") || root.getObjectByName("head");
  if (!head) {
    return;
  }

  const nod = Number(nmm?.nod ?? 0);
  const shake = Number(nmm?.head_shake ?? 0);

  head.rotation.x = THREE.MathUtils.degToRad(-10 * nod);
  head.rotation.y = THREE.MathUtils.degToRad(10 * shake);
}

export default function AvatarRenderer({ clipQueue }) {
  const mountRef = useRef(null);
  const avatarRef = useRef(null);
  const mixerRef = useRef(null);
  const clipsRef = useRef({});

  useEffect(() => {
    if (!mountRef.current) {
      return undefined;
    }

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(window.devicePixelRatio);
    renderer.setSize(mountRef.current.clientWidth, 560);
    mountRef.current.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#f5f4ef");

    const camera = new THREE.PerspectiveCamera(45, mountRef.current.clientWidth / 560, 0.1, 100);
    camera.position.set(0, 1.5, 2.4);

    scene.add(new THREE.AmbientLight(0xffffff, 1.1));
    const keyLight = new THREE.DirectionalLight(0xfff6de, 1.0);
    keyLight.position.set(2, 4, 3);
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0xd5f0ff, 0.7);
    fillLight.position.set(-2, 2, 2);
    scene.add(fillLight);

    const loader = new GLTFLoader();
    loader.load(
      "/avatar/signer.glb",
      (gltf) => {
        avatarRef.current = gltf.scene;
        scene.add(gltf.scene);

        mixerRef.current = new THREE.AnimationMixer(gltf.scene);
        gltf.animations.forEach((clip) => {
          clipsRef.current[clip.name] = clip;
        });
      },
      undefined,
      () => {
        // Keep rendering even when avatar is missing so the UI stays responsive.
      }
    );

    const clock = new THREE.Clock();
    let raf = 0;

    const animate = () => {
      raf = requestAnimationFrame(animate);
      mixerRef.current?.update(clock.getDelta());
      renderer.render(scene, camera);
    };
    animate();

    const onResize = () => {
      if (!mountRef.current) {
        return;
      }
      const width = mountRef.current.clientWidth;
      renderer.setSize(width, 560);
      camera.aspect = width / 560;
      camera.updateProjectionMatrix();
    };

    window.addEventListener("resize", onResize);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", onResize);
      renderer.dispose();
      mountRef.current?.removeChild(renderer.domElement);
    };
  }, []);

  useEffect(() => {
    if (!Array.isArray(clipQueue) || clipQueue.length === 0 || !mixerRef.current || !avatarRef.current) {
      return undefined;
    }

    let cancelled = false;

    const runSequence = async () => {
      for (const item of clipQueue) {
        if (cancelled) {
          return;
        }

        const clip = clipsRef.current[item.clip_id];
        if (clip) {
          const action = mixerRef.current.clipAction(clip);
          action.reset();
          action.setLoop(THREE.LoopOnce, 1);
          action.clampWhenFinished = true;
          action.play();
        }

        applyNmmToMorphTargets(avatarRef.current, item.nmm || {});
        applyHeadPose(avatarRef.current, item.nmm || {});

        await new Promise((resolve) => {
          setTimeout(resolve, Number(item.duration_ms ?? 600));
        });
      }
    };

    runSequence();

    return () => {
      cancelled = true;
    };
  }, [clipQueue]);

  return (
    <section className="panel avatar-panel">
      <h2>Neural Signer</h2>
      <div className="avatar-stage" ref={mountRef} />
      <p className="muted">ReadyPlayerMe avatar plays mapped clips with NMM morph targets.</p>
    </section>
  );
}
