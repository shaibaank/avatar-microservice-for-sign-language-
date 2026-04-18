export default function TextPanel({
  inputText,
  onInputChange,
  onSend,
  recognizedText,
  gloss,
  method,
  status
}) {
  return (
    <section className="panel text-panel">
      <h2>Language Bridge</h2>
      <p className="muted">Type text for Text to Sign, or sign on webcam for Sign to Text.</p>

      <label htmlFor="text-input">Input text</label>
      <textarea
        id="text-input"
        value={inputText}
        onChange={(event) => onInputChange(event.target.value)}
        placeholder="Type something like: What is your name?"
      />

      <button type="button" className="send-btn" onClick={onSend}>
        Send To Signer
      </button>

      <div className="status-row">
        <span>Bridge method: {method}</span>
        <span>{status}</span>
      </div>

      <div className="output-block">
        <h3>Recognized Text</h3>
        <p>{recognizedText || "No sentence yet."}</p>
      </div>

      <div className="output-block">
        <h3>Gloss Tokens</h3>
        <p>{gloss.length ? gloss.join(" ") : "No tokens yet."}</p>
      </div>
    </section>
  );
}
