import { useCallback, useEffect, useRef, useState } from "react";

export default function useWebSocket(url, onMessage) {
  const socketRef = useRef(null);
  const onMessageRef = useRef(onMessage);
  const [readyState, setReadyState] = useState(WebSocket.CLOSED);
  const [error, setError] = useState("");

  useEffect(() => {
    onMessageRef.current = onMessage;
  }, [onMessage]);

  useEffect(() => {
    const socket = new WebSocket(url);
    socketRef.current = socket;

    socket.onopen = () => {
      setReadyState(WebSocket.OPEN);
      setError("");
    };

    socket.onclose = () => {
      setReadyState(WebSocket.CLOSED);
    };

    socket.onerror = () => {
      setError(`WebSocket error for ${url}`);
    };

    socket.onmessage = (event) => {
      try {
        const parsed = JSON.parse(event.data);
        onMessageRef.current?.(parsed);
      } catch (err) {
        setError(`Invalid WebSocket payload: ${String(err)}`);
      }
    };

    return () => {
      socket.close();
      socketRef.current = null;
    };
  }, [url]);

  const sendJson = useCallback((payload) => {
    const socket = socketRef.current;
    if (!socket || socket.readyState !== WebSocket.OPEN) {
      return false;
    }
    socket.send(JSON.stringify(payload));
    return true;
  }, []);

  return { sendJson, readyState, error };
}
