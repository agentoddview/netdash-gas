import React from "react";
import { Bus, LayoutList, Route, Search, UserRound } from "lucide-react";

export type PanelMode = "servers" | "player" | "stops" | "buses" | "route";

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
          className={`panel-mode-row__icon-btn ${mode === "servers" ? "panel-mode-row__icon-btn--active" : ""}`}
          onClick={() => setMode("servers")}
          title="Servers & Players"
          aria-label="Servers & Players"
        >
          <LayoutList size={16} />
        </button>
        <button
          type="button"
          className={`panel-mode-row__icon-btn ${mode === "player" ? "panel-mode-row__icon-btn--active" : ""}`}
          onClick={() => setMode("player")}
          title="Live Player"
          aria-label="Live Player"
        >
          <UserRound size={16} />
        </button>
        <button
          type="button"
          className={`panel-mode-row__icon-btn ${mode === "buses" ? "panel-mode-row__icon-btn--active" : ""}`}
          onClick={() => setMode("buses")}
          title="Live Buses"
          aria-label="Live Buses"
        >
          <Bus size={16} />
        </button>
        <button
          type="button"
          className={`panel-mode-row__icon-btn ${mode === "route" ? "panel-mode-row__icon-btn--active" : ""}`}
          onClick={() => setMode("route")}
          title="Route Map"
          aria-label="Route Map"
        >
          <Route size={16} />
        </button>
        <button
          type="button"
          className={`panel-mode-row__icon-btn ${mode === "stops" ? "panel-mode-row__icon-btn--active" : ""}`}
          onClick={() => setMode("stops")}
          title="Stop Select"
          aria-label="Stop Select"
        >
          <Search size={16} />
        </button>
      </div>
    </div>
  );
};

export default PanelModeRow;
