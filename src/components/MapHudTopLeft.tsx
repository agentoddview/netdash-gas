import React from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../AuthGate";
import { canAccessModeration } from "../utils/moderationPermissions";

type ActiveTab = "main" | "servers" | "players" | "statistics" | "moderation" | "staff";

type MapHudTopLeftProps = {
  activeTab: ActiveTab;
  title?: string;
  eyebrow?: string;
};

const tabs: Array<{ id: ActiveTab; label: string; path: string }> = [
  { id: "main", label: "Main", path: "/" },
  { id: "servers", label: "Servers", path: "/servers" },
  { id: "players", label: "Players", path: "/players" },
  { id: "statistics", label: "Statistics", path: "/statistics" },
  { id: "moderation", label: "Moderation", path: "/moderation" },
];

const MapHudTopLeft: React.FC<MapHudTopLeftProps> = ({
  activeTab,
  title = "Operations Pulse",
  eyebrow = "Network Dashboard",
}) => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const isSupervisorPlus =
    user?.permissions?.isSupervisor || user?.permissions?.isAdmin;
  const showModerationTab = canAccessModeration(user?.permissions);

  return (
    <div className="map-shell-card hudTopLeft">
      <div className="hudTopLeft-head">
        <p className="eyebrow">{eyebrow}</p>
        <h1>{title}</h1>
      </div>
      <div className="hudTopLeft-tabs top-nav" role="tablist" aria-label="Dashboard sections">
        {tabs.filter((tab) => tab.id !== "moderation" || showModerationTab).map((tab) => (
          <button
            key={tab.id}
            type="button"
            className={`nav-link ${activeTab === tab.id ? "nav-link--active" : ""}`}
            onClick={() => navigate(tab.path)}
            role="tab"
            aria-selected={activeTab === tab.id}
          >
            {tab.label}
          </button>
        ))}
        {isSupervisorPlus && (
          <button
            type="button"
            className={`nav-link ${activeTab === "staff" ? "nav-link--active" : ""}`}
            onClick={() => navigate("/staff")}
            role="tab"
            aria-selected={activeTab === "staff"}
          >
            Staff
          </button>
        )}
      </div>
    </div>
  );
};

export default MapHudTopLeft;
