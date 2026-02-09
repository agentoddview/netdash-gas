import React from "react";
import { useNavigate } from "react-router-dom";

type ActiveTab = "main" | "servers" | "players" | "statistics";

type MapHudTopLeftProps = {
  activeTab: ActiveTab;
  title?: string;
  eyebrow?: string;
  serverSelect?: React.ReactNode;
  showServerSelect?: boolean;
};

const tabs: Array<{ id: ActiveTab; label: string; path: string }> = [
  { id: "main", label: "Main", path: "/" },
  { id: "servers", label: "Servers", path: "/servers" },
  { id: "players", label: "Players", path: "/players" },
  { id: "statistics", label: "Statistics", path: "/statistics" },
];

const MapHudTopLeft: React.FC<MapHudTopLeftProps> = ({
  activeTab,
  title = "Operations Pulse",
  eyebrow = "Network Dashboard",
  serverSelect,
  showServerSelect = true,
}) => {
  const navigate = useNavigate();

  return (
    <div className="map-shell-card hudTopLeft">
      <div className="hudTopLeft-head">
        <p className="eyebrow">{eyebrow}</p>
        <h1 className="hudTopLeft-title">{title}</h1>
      </div>
      <div className="hudTopLeft-tabs top-nav">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            className={`nav-link ${activeTab === tab.id ? "nav-link--active" : ""}`}
            onClick={() => navigate(tab.path)}
          >
            {tab.label}
          </button>
        ))}
      </div>
      <div className="hudTopLeft-selectRow">
        <span className="hudTopLeft-label">Server</span>
        <div className="hudTopLeft-selectControl">
          {showServerSelect ? serverSelect : <div className="hudTopLeft-selectPlaceholder" aria-hidden="true" />}
        </div>
      </div>
    </div>
  );
};

export default MapHudTopLeft;

