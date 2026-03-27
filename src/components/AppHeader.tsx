import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Menu, X } from "lucide-react";
import { useAuth } from "../AuthGate";
import { useGame } from "../GameContext";
import { useTheme } from "../ThemeContext";
import { canAccessModeration } from "../utils/moderationPermissions";

export type AppHeaderProps = {
  activeTab: "main" | "servers" | "players" | "statistics" | "moderation" | "staff";
  showLiveDot?: boolean;
  liveLabel?: string;
  title?: string;
};

const AppHeader: React.FC<AppHeaderProps> = ({ activeTab, showLiveDot = false, liveLabel = "Live", title }) => {
  const { user, logout } = useAuth();
  const { currentGame, setCurrentGame, availableGames } = useGame();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const avatarSrc = user?.avatarUrl;
  const avatarFallback = user?.username?.charAt(0)?.toUpperCase() ?? "?";
  const showModerationTab = canAccessModeration(user?.permissions);

  const navTo = (path: string) => {
    setMobileMenuOpen(false);
    navigate(path);
  };

  return (
    <header className="header">
      <div>
        <p className="eyebrow">Network Dashboard</p>
        <h1>{title || "Operations Pulse"}</h1>
        <div className="top-nav">
          <button
            className={`nav-link ${activeTab === "main" ? "nav-link--active" : ""}`}
            onClick={() => navigate("/")}
          >
            Main
          </button>
          <button
            className={`nav-link ${activeTab === "servers" ? "nav-link--active" : ""}`}
            onClick={() => navigate("/servers")}
          >
            Servers
          </button>
          <button
            className={`nav-link ${activeTab === "players" ? "nav-link--active" : ""}`}
            onClick={() => navigate("/players")}
          >
            Players
          </button>
          <button
            className={`nav-link ${activeTab === "statistics" ? "nav-link--active" : ""}`}
            onClick={() => navigate("/statistics")}
          >
            Statistics
          </button>
          {showModerationTab && (
            <button
              className={`nav-link ${activeTab === "moderation" ? "nav-link--active" : ""}`}
              onClick={() => navigate("/moderation")}
            >
              Moderation
            </button>
          )}
          {(user?.permissions.isSupervisor || user?.permissions.isAdmin) && (
            <button
              className={`nav-link ${activeTab === "staff" ? "nav-link--active" : ""}`}
              onClick={() => navigate("/staff")}
            >
              Staff
            </button>
          )}
        </div>
      </div>
      <div className="header-right">
        {availableGames.length > 1 && (
          <div className="game-selector-wrapper">
            <label className="game-selector-label">GAME</label>
            <select
              value={currentGame}
              onChange={(e) => setCurrentGame(e.target.value)}
              className="game-selector"
            >
              {availableGames.map((g) => (
                <option key={g.slug} value={g.slug}>{g.displayName}</option>
              ))}
            </select>
          </div>
        )}
        {showLiveDot && (
          <div className="status-chip">
            <span className="dot" />
            {liveLabel}
          </div>
        )}
        <div className="account-menu">
          <button
            className="account-trigger"
            onClick={() => setOpen((v) => !v)}
            aria-haspopup="true"
            aria-expanded={open}
          >
            {avatarSrc ? (
              <img src={avatarSrc} alt={`${user?.username} avatar`} className="account-avatar" />
            ) : (
              <div className="avatar-fallback">{avatarFallback}</div>
            )}
            <span className="account-name">{user?.username}</span>
          </button>
          {open && (
            <div className="account-dropdown">
              <button className="account-item" onClick={toggleTheme}>
                {theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
              </button>
              {(user?.permissions.administration ?? 0) >= 6 && (
                <button
                  className="account-item"
                  onClick={() => {
                    setOpen(false);
                    navigate("/admin/users");
                  }}
                >
                  Account Admin
                </button>
              )}
              <button
                className="account-item"
                onClick={() => {
                  setOpen(false);
                  navigate("/settings");
                }}
              >
                Settings
              </button>
              <button
                className="account-item"
                onClick={() => {
                  setOpen(false);
                  logout();
                }}
              >
                Log out
              </button>
            </div>
          )}
        </div>
      </div>

      <button
        className="mobile-menu-toggle"
        onClick={() => setMobileMenuOpen((v) => !v)}
        aria-label="Toggle menu"
      >
        {mobileMenuOpen ? <X size={24} /> : <Menu size={24} />}
      </button>

      <div className={`mobile-menu-overlay${mobileMenuOpen ? " open" : ""}`}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
          <h2 style={{ margin: 0, fontSize: 20 }}>Menu</h2>
          <button
            className="mobile-menu-toggle"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Close menu"
            style={{ display: "grid" }}
          >
            <X size={24} />
          </button>
        </div>
        <button className={`nav-link ${activeTab === "main" ? "nav-link--active" : ""}`} onClick={() => navTo("/")}>
          Main
        </button>
        <button className={`nav-link ${activeTab === "servers" ? "nav-link--active" : ""}`} onClick={() => navTo("/servers")}>
          Servers
        </button>
        <button className={`nav-link ${activeTab === "players" ? "nav-link--active" : ""}`} onClick={() => navTo("/players")}>
          Players
        </button>
        <button className={`nav-link ${activeTab === "statistics" ? "nav-link--active" : ""}`} onClick={() => navTo("/statistics")}>
          Statistics
        </button>
        {showModerationTab && (
          <button
            className={`nav-link ${activeTab === "moderation" ? "nav-link--active" : ""}`}
            onClick={() => navTo("/moderation")}
          >
            Moderation
          </button>
        )}
        {(user?.permissions.isSupervisor || user?.permissions.isAdmin) && (
          <button className={`nav-link ${activeTab === "staff" ? "nav-link--active" : ""}`} onClick={() => navTo("/staff")}>
            Staff
          </button>
        )}

        {availableGames.length > 1 && (
          <div className="game-selector-wrapper" style={{ width: "100%", marginTop: 8 }}>
            <label className="game-selector-label">GAME</label>
            <select
              value={currentGame}
              onChange={(e) => setCurrentGame(e.target.value)}
              className="game-selector"
              style={{ width: "100%" }}
            >
              {availableGames.map((g) => (
                <option key={g.slug} value={g.slug}>{g.displayName}</option>
              ))}
            </select>
          </div>
        )}

        <div style={{ borderTop: "1px solid var(--border)", margin: "8px 0" }} />
        <button className="account-item" onClick={() => { setMobileMenuOpen(false); toggleTheme(); }}>
          {theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
        </button>
        <button className="account-item" onClick={() => navTo("/settings")}>
          Settings
        </button>
        {(user?.permissions.administration ?? 0) >= 6 && (
          <button className="account-item" onClick={() => navTo("/admin/users")}>
            Account Admin
          </button>
        )}
        <button className="account-item" onClick={() => { setMobileMenuOpen(false); logout(); }}>
          Log out
        </button>
      </div>
    </header>
  );
};

export default AppHeader;
