import React, { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Menu, X } from "lucide-react";
import { useAuth } from "../AuthGate";
import { useTheme } from "../ThemeContext";
import MapHudTopLeft from "./MapHudTopLeft";
import DashboardSubNav from "./DashboardSubNav";
import "./MapShell.css";

type ActiveTab = "main" | "servers" | "players" | "statistics";

type MapShellProps = {
  className?: string;
  activeTab: ActiveTab;
  title?: string;
  eyebrow?: string;
  showLiveDot?: boolean;
  liveLabel?: string;
  styles?: string;
  serverSelect?: React.ReactNode;
  showServerSelect?: boolean;
  showSubNav?: boolean;
  showLeftRailToggle?: boolean;
  leftOverlay?: React.ReactNode;
  topRightStats: {
    playersOnline: number | string;
    serversOnline: number | string;
    lastUpdated: string;
  };
  drawerTitle?: string;
  drawerOpen: boolean;
  onToggleDrawer: () => void;
  onCloseDrawer: () => void;
  drawerContent: React.ReactNode;
  children: React.ReactNode;
};

const MapShell: React.FC<MapShellProps> = ({
  className,
  activeTab,
  title = "Operations Pulse",
  eyebrow = "Network Dashboard",
  showLiveDot = true,
  liveLabel = "Live",
  styles,
  serverSelect,
  showServerSelect = true,
  showSubNav = true,
  showLeftRailToggle = true,
  leftOverlay,
  topRightStats,
  drawerTitle = "Servers & Players",
  drawerOpen,
  onToggleDrawer,
  onCloseDrawer,
  drawerContent,
  children,
}) => {
  const navigate = useNavigate();
  const { user, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const [menuOpen, setMenuOpen] = useState(false);

  const avatarSrc = user?.avatarUrl;
  const avatarFallback = useMemo(() => user?.username?.charAt(0)?.toUpperCase() ?? "?", [user?.username]);
  const rootClassName = className ? `map-shell ${className}` : "map-shell";

  return (
    <div className={rootClassName}>
      {styles ? <style>{styles}</style> : null}
      <div className="map-shell-map">{children}</div>

      <div className="overlayLayer">
        {showLeftRailToggle ? (
          <aside className="leftRail">
            <button
              className={`leftRail-menu ${drawerOpen ? "leftRail-menu--open" : ""}`}
              onClick={onToggleDrawer}
              title={drawerOpen ? "Hide servers and players" : "Show servers and players"}
              aria-label={drawerOpen ? "Hide servers and players" : "Show servers and players"}
            >
              {drawerOpen ? <X size={18} /> : <Menu size={18} />}
            </button>
          </aside>
        ) : null}
        {leftOverlay}

        <div className="map-shell-top-left">
          <MapHudTopLeft activeTab={activeTab} title={title} eyebrow={eyebrow} />
        </div>
        {showSubNav ? (
          <div className="map-shell-subnav map-shell-card">
            <DashboardSubNav activeTab={activeTab} />
          </div>
        ) : null}

        {showServerSelect && serverSelect ? (
          <div className="map-shell-server-select map-shell-card">
            <span>Server</span>
            <div className="map-shell-server-select-control">
              {serverSelect}
            </div>
          </div>
        ) : null}

        <div className="topRightHud">
          <div className="map-shell-card topRightStatCard">
            <p className="muted small">Players Online</p>
            <p className="topRightStatValue">{topRightStats.playersOnline}</p>
          </div>
          <div className="map-shell-card topRightStatCard">
            <p className="muted small">Servers Online</p>
            <p className="topRightStatValue">{topRightStats.serversOnline}</p>
          </div>
          <div className="map-shell-card topRightStatCard">
            <p className="muted small">Last Updated</p>
            <p className="topRightStatValue">{topRightStats.lastUpdated}</p>
          </div>
          <div className="map-shell-card topRightChipRow">
            {showLiveDot ? (
              <div className="status-chip">
                <span className="dot" />
                {liveLabel}
              </div>
            ) : null}
            <div className="account-menu">
              <button
                className="account-trigger"
                onClick={() => setMenuOpen((v) => !v)}
                aria-haspopup="true"
                aria-expanded={menuOpen}
              >
                {avatarSrc ? (
                  <img src={avatarSrc} alt={`${user?.username} avatar`} className="account-avatar" />
                ) : (
                  <div className="avatar-fallback">{avatarFallback}</div>
                )}
                <span className="account-name">{user?.username}</span>
              </button>
              {menuOpen ? (
                <div className="account-dropdown">
                  <button className="account-item" onClick={toggleTheme}>
                    {theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
                  </button>
                  {(user?.permissions.administration ?? 0) >= 6 ? (
                    <button
                      className="account-item"
                      onClick={() => {
                        setMenuOpen(false);
                        navigate("/admin/users");
                      }}
                    >
                      Account Admin
                    </button>
                  ) : null}
                  <button
                    className="account-item"
                    onClick={() => {
                      setMenuOpen(false);
                      navigate("/settings");
                    }}
                  >
                    Settings
                  </button>
                  <button
                    className="account-item"
                    onClick={() => {
                      setMenuOpen(false);
                      void logout();
                    }}
                  >
                    Log out
                  </button>
                </div>
              ) : null}
            </div>
          </div>
        </div>

        <div className="drawerHost">
          <aside className={`drawerPanel mapDrawer ${drawerOpen ? "drawerPanel--open" : ""}`}>
            <div className="map-shell-drawer-header">
              <div>
                <p className="muted small">Sidebar</p>
                <h2>{drawerTitle}</h2>
              </div>
              <button className="map-shell-close" onClick={onCloseDrawer} aria-label="Close sidebar">
                <X size={16} />
              </button>
            </div>
            <div className="map-shell-drawer-body">{drawerContent}</div>
          </aside>
        </div>
      </div>
    </div>
  );
};

export default MapShell;
