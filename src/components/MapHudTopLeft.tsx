import React from "react";

type ActiveTab = "main" | "servers" | "players" | "statistics";

type MapHudTopLeftProps = {
  activeTab?: ActiveTab;
  title?: string;
  eyebrow?: string;
};

const MapHudTopLeft: React.FC<MapHudTopLeftProps> = ({
  title = "Operations Pulse",
  eyebrow = "Network Dashboard",
}) => {
  return (
    <div className="map-shell-card hudTopLeft">
      <div className="hudTopLeft-head">
        <p className="eyebrow">{eyebrow}</p>
        <h1 className="hudTopLeft-title">{title}</h1>
      </div>
    </div>
  );
};

export default MapHudTopLeft;
