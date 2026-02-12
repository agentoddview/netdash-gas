import React from "react";
import { BusFront, UserRound, X } from "lucide-react";
import "./LeftRail.css";

export type LeftPanelView = "servers" | "player";

type LeftRailProps = {
  activeView: LeftPanelView;
  onSelectView: (view: LeftPanelView) => void;
  drawerOpen: boolean;
  onOpenDrawer: () => void;
  mode?: "single" | "stacked";
  stackedOpen?: boolean;
  onToggleStackedOpen?: () => void;
  stackedTitle?: string;
  children?: React.ReactNode;
};

const LeftRail: React.FC<LeftRailProps> = ({
  activeView,
  onSelectView,
  drawerOpen,
  onOpenDrawer,
  mode = "single",
  stackedOpen = false,
  onToggleStackedOpen,
  stackedTitle = "Live Player Menu",
  children,
}) => {
  const showStackedPanel = mode === "stacked" && stackedOpen;
  const selectView = (view: LeftPanelView) => {
    onSelectView(view);
    if (!drawerOpen) {
      onOpenDrawer();
    }
  };

  return (
    <aside
      className={`live-left-rail ${showStackedPanel ? "live-left-rail--open" : "live-left-rail--closed"} ${
        mode === "stacked" ? "live-left-rail--stacked" : "live-left-rail--single"
      }`}
    >
      <div className="live-left-rail__controls">
        <button
          type="button"
          className={`live-left-rail__icon-btn ${activeView === "servers" ? "live-left-rail__icon-btn--active" : ""}`}
          onClick={() => selectView("servers")}
          title="Servers & Players"
          aria-label="Show servers and players panel"
        >
          <BusFront size={18} />
        </button>
        <button
          type="button"
          className={`live-left-rail__icon-btn ${activeView === "player" ? "live-left-rail__icon-btn--active" : ""}`}
          onClick={() => selectView("player")}
          title="Live Player Menu"
          aria-label="Show live player menu panel"
        >
          <UserRound size={18} />
        </button>
      </div>

      {showStackedPanel ? (
        <section className="live-left-rail__panel map-shell-card" aria-label="Live player menu rail">
          <header className="live-left-rail__panel-header">
            <div>
              <p className="muted small">Sidebar</p>
              <h2>{stackedTitle}</h2>
            </div>
            <button
              type="button"
              className="live-left-rail__close-btn"
              onClick={onToggleStackedOpen}
              title="Collapse rail panel"
              aria-label="Collapse rail panel"
            >
              <X size={16} />
            </button>
          </header>
          <div className="live-left-rail__panel-body">{children}</div>
        </section>
      ) : null}
    </aside>
  );
};

export default LeftRail;
