import { useCallback, useMemo, useRef, useState } from "react";

import AvatarRenderer from "./components/AvatarRenderer";
import GestureCapture from "./components/GestureCapture";
import ModeSelector from "./components/ModeSelector";
import TextPanel from "./components/TextPanel";
import useAvatar from "./hooks/useAvatar";
import useWebSocket from "./hooks/useWebSocket";

const WS_BASE = import.meta.env.VITE_WS_BASE || "ws://localhost:8000";

export default function App() {
  const [mode, setMode] = useState("atm");
  const [inputText, setInputText] = useState("");
  const [recognizedText, setRecognizedText] = useState("");
  const [glossTokens, setGlossTokens] = useState([]);
  const [bridgeMethod, setBridgeMethod] = useState("rule-based");
  const [rawClips, setRawClips] = useState([]);
  const [appError, setAppError] = useState("");

  const sessionIdRef = useRef(
    typeof crypto !== "undefined" && crypto.randomUUID
      ? crypto.randomUUID()
      : `session-${Date.now()}`
  );
  const lastFrameSentAtRef = useRef(0);

  const handleSignMessage = useCallback((payload) => {
    if (payload.type === "error") {
      setAppError(payload.message || "Sign-to-text stream failed.");
      return;
    }
    if (payload.type === "text") {
      setRecognizedText(payload.text || "");
      setGlossTokens(Array.isArray(payload.gloss) ? payload.gloss : []);
      setAppError("");
    }
  }, []);

  const handleTextMessage = useCallback((payload) => {
    if (payload.type === "error") {
      setAppError(payload.message || "Text-to-sign stream failed.");
      return;
    }
    if (payload.type === "animation") {
      setRawClips(Array.isArray(payload.clips) ? payload.clips : []);
      setGlossTokens(Array.isArray(payload.gloss) ? payload.gloss : []);
      setBridgeMethod(payload.agent2?.method || bridgeMethod);
      setAppError("");
    }
  }, [bridgeMethod]);

  const {
    sendJson: sendSignFrame,
    readyState: signState,
    error: signError
  } = useWebSocket(`${WS_BASE}/ws/sign-to-text`, handleSignMessage);

  const {
    sendJson: sendTextPayload,
    readyState: textState,
    error: textError
  } = useWebSocket(`${WS_BASE}/ws/text-to-sign`, handleTextMessage);

  const onLandmarks = useCallback(
    (landmarks) => {
      const now = performance.now();
      if (now - lastFrameSentAtRef.current < 66) {
        return;
      }
      lastFrameSentAtRef.current = now;

      sendSignFrame({
        landmarks,
        session_id: sessionIdRef.current
      });
    },
    [sendSignFrame]
  );

  const sendTextToSigner = useCallback(() => {
    const text = inputText.trim();
    if (!text) {
      return;
    }
    const ok = sendTextPayload({ text });
    if (!ok) {
      setAppError("Text channel is not connected yet.");
    }
  }, [inputText, sendTextPayload]);

  const clipQueue = useAvatar(rawClips);

  const status = useMemo(() => {
    const signOk = signState === WebSocket.OPEN;
    const textOk = textState === WebSocket.OPEN;
    return signOk && textOk ? "Both channels connected" : "Connecting channels...";
  }, [signState, textState]);

  return (
    <main className="omnisign-shell" data-mode={mode}>
      <header className="hero">
        <div>
          <p className="kicker">OmniSign</p>
          <h1>Four-Agent Real-Time Sign Language System</h1>
          <p>
            Gesture to text and text to avatar sign output with modular services, browser-side MediaPipe,
            and a pre-rigged ReadyPlayerMe signer.
          </p>
        </div>
        <ModeSelector mode={mode} onChange={setMode} />
      </header>

      <section className="grid-layout">
        <GestureCapture onLandmarks={onLandmarks} />

        <TextPanel
          inputText={inputText}
          onInputChange={setInputText}
          onSend={sendTextToSigner}
          recognizedText={recognizedText}
          gloss={glossTokens}
          method={bridgeMethod}
          status={status}
        />

        <AvatarRenderer clipQueue={clipQueue} />
      </section>

      {(appError || signError || textError) && (
        <footer className="error-strip">{appError || signError || textError}</footer>
      )}
    </main>
  );
}
