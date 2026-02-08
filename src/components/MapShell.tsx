import React, { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Menu, X } from "lucide-react";
import { useAuth } from "../AuthGate";
import { useTheme } from "../ThemeContext";
import "./MapShell.css";

type ActiveTab = "main" | "servers" | "players" | "statistics";

type MapShellProps = {
  activeTab: ActiveTab;
  title?: string;
  eyebrow?: string;
  showLiveDot?: boolean;
  liveLabel?: string;
  styles?: string;
  controls?: React.ReactNode;
  stats?: React.ReactNode;
  drawerTitle?: string;
  drawerOpen: boolean;
  onToggleDrawer: () => void;
  onCloseDrawer: () => void;
  drawerContent: React.ReactNode;
  children: React.ReactNode;
};

const tabs: Array<{ id: ActiveTab; label: string; path: string }> = [
  { id: "main", label: "Main", path: "/" },
  { id: "servers", label: "Servers", path: "/servers" },
  { id: "players", label: "Players", path: "/players" },
  { id: "statistics", label: "Statistics", path: "/statistics" },
];

const MapShell: React.FC<MapShellProps> = ({
  activeTab,
  title = "Operations Pulse",
  eyebrow = "Network Dashboard",
  showLiveDot = true,
  liveLabel = "Live",
  styles,
  controls,
  stats,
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

  return (
    <div className="map-shell">
      {styles ? <style>{styles}</style> : null}
      <div className="map-shell-map">{children}</div>

      <div className="overlayLayer">
        <aside className="leftRail">
          <div className="leftRail-brand" aria-hidden="true">
            N
          </div>
          <div className="leftRail-main">
            <button
              className={`leftRail-menu ${drawerOpen ? "leftRail-menu--open" : ""}`}
              onClick={onToggleDrawer}
              title={drawerOpen ? "Hide servers and players" : "Show servers and players"}
              aria-label={drawerOpen ? "Hide servers and players" : "Show servers and players"}
            >
              {drawerOpen ? <X size={18} /> : <Menu size={18} />}
            </button>
          </div>
        </aside>

        <div className="map-shell-top-left">
          <div className="map-shell-card map-shell-brand-card">
            <p className="eyebrow">{eyebrow}</p>
            <h1 className="map-shell-title">{title}</h1>
            <div className="top-nav">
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
          </div>
          {controls ? <div className="map-shell-card map-shell-controls-card">{controls}</div> : null}
        </div>

        <div className="map-shell-top-right">
          {stats}
          <div className="map-shell-card map-shell-account-row">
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
