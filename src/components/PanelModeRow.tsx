import React from "react";

export type PanelMode = "servers" | "player";

type PanelModeRowProps = {
  mode: PanelMode;
  setMode: (mode: PanelMode) => void;
};

const PanelModeRow: React.FC<PanelModeRowProps> = ({ mode, setMode }) => {
  return (
    <div className="panel-mode-row">
      <span className="panel-mode-row__label muted small">Panels</span>
      <div className="panel-mode-row__buttons">
        <button
          type="button"
          className={`nav-link ${mode === "servers" ? "nav-link--active" : ""}`}
          onClick={() => setMode("servers")}
        >
          Servers & Players
        </button>
        <button
          type="button"
          className={`nav-link ${mode === "player" ? "nav-link--active" : ""}`}
          onClick={() => setMode("player")}
        >
          Live Player
        </button>
      </div>
    </div>
  );
};

export default PanelModeRow;
