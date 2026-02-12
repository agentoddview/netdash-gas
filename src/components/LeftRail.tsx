import React from "react";
import { List, Menu, X } from "lucide-react";
import "./LeftRail.css";

type LeftRailProps = {
  isOpen: boolean;
  onToggleOpen: () => void;
  drawerOpen: boolean;
  onToggleDrawer: () => void;
  children: React.ReactNode;
};

const LeftRail: React.FC<LeftRailProps> = ({
  isOpen,
  onToggleOpen,
  drawerOpen,
  onToggleDrawer,
  children,
}) => {
  return (
    <aside className={`live-left-rail ${isOpen ? "live-left-rail--open" : "live-left-rail--closed"}`}>
      <div className="live-left-rail__controls">
        <button
          type="button"
          className={`live-left-rail__icon-btn ${isOpen ? "live-left-rail__icon-btn--active" : ""}`}
          onClick={onToggleOpen}
          title={isOpen ? "Collapse live player menu" : "Expand live player menu"}
          aria-label={isOpen ? "Collapse live player menu" : "Expand live player menu"}
        >
          <Menu size={18} />
        </button>
        <button
          type="button"
          className={`live-left-rail__icon-btn ${drawerOpen ? "live-left-rail__icon-btn--active" : ""}`}
          onClick={onToggleDrawer}
          title={drawerOpen ? "Hide servers and players" : "Show servers and players"}
          aria-label={drawerOpen ? "Hide servers and players" : "Show servers and players"}
        >
          <List size={18} />
        </button>
      </div>

      {isOpen ? (
        <section className="live-left-rail__panel map-shell-card" aria-label="Live player menu rail">
          <header className="live-left-rail__panel-header">
            <div>
              <p className="muted small">Sidebar</p>
              <h2>Live Player Menu</h2>
            </div>
            <button
              type="button"
              className="live-left-rail__close-btn"
              onClick={onToggleOpen}
              title="Collapse live player menu"
              aria-label="Collapse live player menu"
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
