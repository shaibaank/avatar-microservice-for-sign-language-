import { useEffect, useRef, useState } from "react";
import { FilesetResolver, HandLandmarker } from "@mediapipe/tasks-vision";

export default function GestureCapture({ onLandmarks }) {
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const detectorRef = useRef(null);
  const rafRef = useRef(0);
  const runningRef = useRef(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const setup = async () => {
      try {
        const vision = await FilesetResolver.forVisionTasks(
          "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm"
        );

        detectorRef.current = await HandLandmarker.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath:
              "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task",
            delegate: "GPU"
          },
          numHands: 1,
          runningMode: "VIDEO"
        });

        streamRef.current = await navigator.mediaDevices.getUserMedia({
          video: { width: 640, height: 480 },
          audio: false
        });

        if (!videoRef.current) {
          return;
        }

        videoRef.current.srcObject = streamRef.current;
        await videoRef.current.play();

        runningRef.current = true;
        detectFrame();
      } catch (err) {
        setError(`Camera or MediaPipe init failed: ${String(err)}`);
      }
    };

    const detectFrame = () => {
      if (!runningRef.current || !videoRef.current || !detectorRef.current) {
        return;
      }

      const now = performance.now();
      const result = detectorRef.current.detectForVideo(videoRef.current, now);
      const landmarks = result.landmarks?.[0];

      if (landmarks?.length === 21) {
        const flat = landmarks.flatMap((point) => [point.x, point.y]);
        onLandmarks(flat);
      }

      rafRef.current = requestAnimationFrame(detectFrame);
    };

    setup();

    return () => {
      runningRef.current = false;
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current);
      }
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
      }
      detectorRef.current?.close();
    };
  }, [onLandmarks]);

  return (
    <section className="panel capture-panel">
      <h2>Live Gesture Capture</h2>
      <video ref={videoRef} className="camera" muted playsInline />
      <p className="muted">MediaPipe WASM hand tracking runs fully in your browser.</p>
      {error ? <p className="error">{error}</p> : null}
    </section>
  );
}
