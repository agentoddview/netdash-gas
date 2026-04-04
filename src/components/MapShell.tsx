import React, { useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { X, Maximize2, Minimize2 } from "lucide-react";
import { useAuth } from "../AuthGate";
import { useTheme } from "../ThemeContext";
import MapHudTopLeft from "./MapHudTopLeft";
import "./PageShell.css";
import "./MapShell.css";

type ActiveTab = "main" | "servers" | "players" | "statistics" | "staff";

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
  panelModeRow?: React.ReactNode;
  topRightStats: {
    playersOnline: number | string;
    serversOnline: number | string;
    lastUpdated: string;
  };
  drawerTitle?: string;
  drawerOpen: boolean;
  onCloseDrawer?: () => void;
  drawerContent: React.ReactNode;
  floatingBottomRight?: React.ReactNode;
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
  panelModeRow,
  topRightStats,
  drawerTitle = "Servers & Players",
  drawerOpen,
  onCloseDrawer,
  drawerContent,
  floatingBottomRight,
  children,
}) => {
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const [menuOpen, setMenuOpen] = useState(false);
  const [mobileDrawerExpanded, setMobileDrawerExpanded] = useState(false);
  const [mobileMapFullscreen, setMobileMapFullscreen] = useState(false);
  const [isMobile, setIsMobile] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia("(max-width: 768px)");
    setIsMobile(mq.matches);
    const handler = (e: MediaQueryListEvent) => setIsMobile(e.matches);
    mq.addEventListener("change", handler);
    return () => mq.removeEventListener("change", handler);
  }, []);

  const avatarSrc = user?.avatarUrl;
  const avatarFallback = useMemo(() => user?.username?.charAt(0)?.toUpperCase() ?? "?", [user?.username]);
  const rootClassName = [
    "map-shell",
    className,
    panelModeRow ? "map-shell--has-panel-mode-row" : "",
    drawerOpen ? "map-shell--drawer-open" : "map-shell--drawer-closed",
    isMobile && !mobileDrawerExpanded ? "map-shell--drawer-collapsed" : "",
    isMobile && mobileMapFullscreen ? "map-shell--mobile-fullscreen" : "",
  ].filter(Boolean).join(" ");

  return (
    <div className={rootClassName}>
      {styles ? <style>{styles}</style> : null}
      <div className="map-shell-map">{children}</div>

      <div className="overlayLayer">
        <div className="map-shell-overlay-layout">
          <div className="page-shell__container map-shell-overlay-container">
            <div className="map-shell-header-grid">
              <div className="map-shell-top-left">
                <MapHudTopLeft activeTab={activeTab} title={title} eyebrow={eyebrow} />
              </div>
            </div>

            {panelModeRow ? (
              <div className="map-shell-panel-mode-row map-shell-card">{panelModeRow}</div>
            ) : null}

            <div className="map-shell-content-grid">
              <div className="drawerHost">
                <aside
                  className={`drawerPanel mapDrawer ${drawerOpen ? "drawerPanel--open" : ""}`}
                  onTouchMove={(e) => e.stopPropagation()}
                >
                  <div
                    className="map-shell-drawer-header"
                    onClick={() => { if (isMobile) setMobileDrawerExpanded((v) => !v); }}
                    role={isMobile ? "button" : undefined}
                    tabIndex={isMobile ? 0 : undefined}
                  >
                    <div>
                      <p className="muted small">
                        {isMobile
                          ? mobileDrawerExpanded ? "▼ Tap to collapse" : "▲ Tap to expand"
                          : "Selection"}
                      </p>
                      <h2>{drawerTitle}</h2>
                    </div>
                    {onCloseDrawer ? (
                      <button className="map-shell-close" onClick={(e) => { e.stopPropagation(); onCloseDrawer(); }} aria-label="Close sidebar">
                        <X size={16} />
                      </button>
                    ) : null}
                  </div>
                  <div className="map-shell-drawer-body">
                    {isMobile && showServerSelect && serverSelect ? (
                      <div className="mobile-server-select">
                        <span className="muted small">Server</span>
                        <div className="map-shell-server-select-control">{serverSelect}</div>
                      </div>
                    ) : null}
                    {drawerContent}
                  </div>
                </aside>
              </div>
            </div>

            <div className="topRightStack">
              <div className="topRightHud topRightHud--primary">
                {!isMobile && showServerSelect && serverSelect ? (
                  <div className="map-shell-server-select map-shell-card">
                    <span>Server</span>
                    <div className="map-shell-server-select-control">
                      {serverSelect}
                    </div>
                  </div>
                ) : null}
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
              </div>

              <div className="topRightHud topRightHud--secondary">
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
                            navigate("/settings", {
                              state: { backgroundLocation: location },
                            });
                          }}
                        >
                          Settings
                        </button>
                      </div>
                    ) : null}
                  </div>
                </div>
              </div>
            </div>

            {floatingBottomRight ? (
              <div className="bottomRightStack">{floatingBottomRight}</div>
            ) : null}
          </div>
        </div>
      </div>

      {isMobile ? (
        <button
          className="mobile-map-expand-btn"
          onClick={() => {
            setMobileMapFullscreen((v) => {
              if (v) setMobileDrawerExpanded(false);
              return !v;
            });
          }}
          aria-label={mobileMapFullscreen ? "Show UI" : "Expand map"}
        >
          {mobileMapFullscreen ? <Minimize2 size={18} /> : <Maximize2 size={18} />}
        </button>
      ) : null}
    </div>
  );
};

export default MapShell;
