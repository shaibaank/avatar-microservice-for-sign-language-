export default function ModeSelector({ mode, onChange }) {
  const options = [
    { id: "atm", label: "ATM Mode" },
    { id: "hospital", label: "Hospital Mode" },
    { id: "videocall", label: "Video Call" }
  ];

  return (
    <div className="mode-selector">
      {options.map((option) => (
        <button
          key={option.id}
          type="button"
          className={mode === option.id ? "mode-btn active" : "mode-btn"}
          onClick={() => onChange(option.id)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
