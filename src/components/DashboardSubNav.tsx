import React from "react";
import { useNavigate } from "react-router-dom";

type ActiveTab = "main" | "servers" | "players" | "statistics";

type DashboardSubNavProps = {
  activeTab: ActiveTab;
};

const tabs: Array<{ id: ActiveTab; label: string; path: string }> = [
  { id: "main", label: "Main", path: "/" },
  { id: "servers", label: "Servers", path: "/servers" },
  { id: "players", label: "Players", path: "/players" },
  { id: "statistics", label: "Statistics", path: "/statistics" },
];

const DashboardSubNav: React.FC<DashboardSubNavProps> = ({ activeTab }) => {
  const navigate = useNavigate();

  return (
    <div className="map-shell-subnav-inner top-nav" role="tablist" aria-label="Dashboard sections">
      {tabs.map((tab) => (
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
    </div>
  );
};

export default DashboardSubNav;
