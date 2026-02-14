import React from "react";
import { useNavigate } from "react-router-dom";

type ActiveTab = "main" | "servers" | "players" | "statistics";

type OperationsPulseBarProps = {
  activeTab: ActiveTab;
  title?: string;
};

const tabs: Array<{ id: ActiveTab; label: string; path: string }> = [
  { id: "main", label: "Main", path: "/" },
  { id: "servers", label: "Servers", path: "/servers" },
  { id: "players", label: "Players", path: "/players" },
  { id: "statistics", label: "Statistics", path: "/statistics" },
];

const OperationsPulseBar: React.FC<OperationsPulseBarProps> = ({ activeTab, title = "Operations Pulse" }) => {
  const navigate = useNavigate();

  return (
    <div className="map-shell-card operations-pulse-bar" role="tablist" aria-label="Primary navigation">
      <div className="operations-pulse-bar__title" aria-hidden="true">
        {title}
      </div>
      <div className="operations-pulse-bar__tabs">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            className={`nav-link operations-pulse-bar__tab ${activeTab === tab.id ? "nav-link--active" : ""}`}
            onClick={() => navigate(tab.path)}
            role="tab"
            aria-selected={activeTab === tab.id}
          >
            {tab.label}
          </button>
        ))}
      </div>
    </div>
  );
};

export default OperationsPulseBar;
