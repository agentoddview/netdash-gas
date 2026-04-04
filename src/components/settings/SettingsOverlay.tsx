import React, { useMemo, useState } from "react";
import {
  useLocation,
  useNavigate,
  type Location,
} from "react-router-dom";
import { X } from "lucide-react";
import { useAuth } from "../../AuthGate";
import {
  useDashboardPreferences,
  type NotificationCategory,
} from "../../DashboardPreferencesContext";
import { useTheme } from "../../ThemeContext";
import "./SettingsOverlay.css";

const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL || "https://api.netransit.net";

const notificationRows: Array<{
  category: NotificationCategory;
  title: string;
  description: string;
}> = [
  {
    category: "joins",
    title: "Joins",
    description: "Show players entering the selected server.",
  },
  {
    category: "leaves",
    title: "Leaves",
    description: "Show players leaving the selected server.",
  },
  {
    category: "cash",
    title: "Cash updates",
    description: "Show meaningful changes in player cash.",
  },
  {
    category: "bus",
    title: "Bus updates",
    description: "Show bus spawns and bus changes.",
  },
  {
    category: "route",
    title: "Route updates",
    description: "Show route starts, changes, and route clears.",
  },
  {
    category: "stop",
    title: "Stop updates",
    description: "Show stop progression updates while driving.",
  },
  {
    category: "team",
    title: "Team changes",
    description: "Show team and role movement.",
  },
  {
    category: "other",
    title: "Other",
    description: "Show uncategorized progression events.",
  },
];

const Switch: React.FC<{
  checked: boolean;
  onClick: () => void;
  ariaLabel: string;
}> = ({ checked, onClick, ariaLabel }) => (
  <button
    type="button"
    className={`settings-overlay__switch${
      checked ? " settings-overlay__switch--on" : ""
    }`}
    aria-label={ariaLabel}
    aria-pressed={checked}
    onClick={onClick}
  />
);

const AccountCard: React.FC<{
  title: string;
  subtitle: string;
  status: string;
  avatarUrl?: string | null;
  fallback: string;
  actions: React.ReactNode;
}> = ({ title, subtitle, status, avatarUrl = null, fallback, actions }) => (
  <div className="settings-overlay__account-card">
    <div className="settings-overlay__account-avatar">
      {avatarUrl ? <img src={avatarUrl} alt={`${title} avatar`} /> : fallback}
    </div>
    <div className="settings-overlay__account-meta">
      <p className="settings-overlay__account-name">{title}</p>
      <p className="settings-overlay__account-subtitle">{subtitle}</p>
      <p className="settings-overlay__account-subtitle">{status}</p>
    </div>
    <div className="settings-overlay__account-actions">{actions}</div>
  </div>
);

const SettingsOverlay: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { theme, toggleTheme } = useTheme();
  const {
    user,
    logout,
    unlinkDiscord,
    unlinkRoblox,
  } = useAuth();
  const {
    compactPlayers,
    compactServers,
    notificationsVisible,
    notificationCategories,
    setCompactPlayers,
    setCompactServers,
    setNotificationsVisible,
    setNotificationCategoryEnabled,
  } = useDashboardPreferences();
  const [unlinkingDiscord, setUnlinkingDiscord] = useState(false);
  const [unlinkingRoblox, setUnlinkingRoblox] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const backgroundLocation = (
    location.state as { backgroundLocation?: Location } | null
  )?.backgroundLocation;

  const robloxLoginUrl = `${API_BASE_URL}/auth/roblox/login`;
  const discordLoginUrl = `${API_BASE_URL}/auth/discord/login`;

  const discordProfile = user?.discord ?? null;
  const discordDisplay =
    discordProfile?.serverDisplayName ||
    discordProfile?.globalName ||
    discordProfile?.username ||
    "Discord not linked";
  const discordHandle = discordProfile?.username
    ? `@${discordProfile.username}`
    : "Not linked";
  const discordLinked = Boolean(discordProfile?.id);
  const robloxLinked = Boolean(user?.robloxUserId);

  const closeOverlay = () => {
    if (backgroundLocation) {
      navigate(-1);
      return;
    }
    navigate("/");
  };

  const handleLogout = async () => {
    await logout();
    navigate("/", { replace: true });
  };

  const handleUnlinkDiscord = async () => {
    setError(null);
    setUnlinkingDiscord(true);
    try {
      await unlinkDiscord();
    } catch {
      setError("Failed to unlink Discord. Try again.");
    } finally {
      setUnlinkingDiscord(false);
    }
  };

  const handleUnlinkRoblox = async () => {
    setError(null);
    setUnlinkingRoblox(true);
    try {
      await unlinkRoblox();
    } catch {
      setError("Failed to unlink Roblox. Try again.");
    } finally {
      setUnlinkingRoblox(false);
    }
  };

  const canOpenAdmin = (user?.permissions.administration ?? 0) >= 6;

  const accountSummary = useMemo(
    () => [
      `${robloxLinked ? "Roblox linked" : "Roblox not linked"}`,
      `${discordLinked ? "Discord linked" : "Discord not linked"}`,
    ].join(" · "),
    [discordLinked, robloxLinked]
  );

  if (!user) return null;

  return (
    <div className="settings-overlay" role="dialog" aria-modal="true">
      <button
        type="button"
        className="settings-overlay__backdrop"
        aria-label="Close settings"
        onClick={closeOverlay}
      />
      <section className="settings-overlay__panel">
        <header className="settings-overlay__header">
          <div className="settings-overlay__header-copy">
            <p className="eyebrow" style={{ margin: 0 }}>
              Dashboard Preferences
            </p>
            <h1 className="settings-overlay__title">Settings</h1>
            <p className="settings-overlay__subtitle">
              Layout, notifications, theme, and account controls for NetDash.
            </p>
            <div className="settings-overlay__header-pills" aria-hidden="true">
              <span className="settings-overlay__header-pill">Layout</span>
              <span className="settings-overlay__header-pill">Notifications</span>
              <span className="settings-overlay__header-pill">Theme</span>
              <span className="settings-overlay__header-pill">Account</span>
            </div>
          </div>
          <button
            type="button"
            className="settings-overlay__close"
            onClick={closeOverlay}
            aria-label="Close settings"
          >
            <X size={18} />
          </button>
        </header>

        <div className="settings-overlay__content">
          <div className="settings-overlay__column">
            <section className="settings-overlay__section">
              <div className="settings-overlay__section-heading">
                <h2 className="settings-overlay__section-title">Layout</h2>
                <p className="settings-overlay__section-copy">
                  Keep the server and player indexes dense without splitting
                  layout logic away from the shared page components.
                </p>
              </div>
              <div className="settings-overlay__toggle-grid">
                <div className="settings-overlay__toggle-row">
                  <div className="settings-overlay__toggle-copy">
                    <strong>Compact players list</strong>
                    <span>
                      Reduce player rows to player, route, and completion state.
                    </span>
                  </div>
                  <Switch
                    checked={compactPlayers}
                    onClick={() => setCompactPlayers(!compactPlayers)}
                    ariaLabel="Toggle compact players list"
                  />
                </div>
                <div className="settings-overlay__toggle-row">
                  <div className="settings-overlay__toggle-copy">
                    <strong>Compact servers list</strong>
                    <span>
                      Use denser server cards and compact player rows per server.
                    </span>
                  </div>
                  <Switch
                    checked={compactServers}
                    onClick={() => setCompactServers(!compactServers)}
                    ariaLabel="Toggle compact servers list"
                  />
                </div>
              </div>
            </section>

            <section className="settings-overlay__section">
              <div className="settings-overlay__section-heading">
                <h2 className="settings-overlay__section-title">
                  Live Notifications
                </h2>
                <p className="settings-overlay__section-copy">
                  Main-dashboard notifications only. Filtering stays scoped to
                  the currently selected server.
                </p>
              </div>
              <div className="settings-overlay__toggle-row">
                <div className="settings-overlay__toggle-copy">
                  <strong>Show notification bar</strong>
                  <span>Keep the bottom-right notification stack enabled.</span>
                </div>
                <Switch
                  checked={notificationsVisible}
                  onClick={() =>
                    setNotificationsVisible(!notificationsVisible)
                  }
                  ariaLabel="Toggle live notifications"
                />
              </div>
              <div className="settings-overlay__notification-grid">
                {notificationRows.map((row) => (
                  <button
                    key={row.category}
                    type="button"
                    className={`settings-overlay__chip-toggle${
                      notificationCategories[row.category]
                        ? " settings-overlay__chip-toggle--on"
                        : ""
                    }`}
                    onClick={() =>
                      setNotificationCategoryEnabled(
                        row.category,
                        !notificationCategories[row.category]
                      )
                    }
                  >
                    <span className="settings-overlay__chip-title">{row.title}</span>
                    <span className="settings-overlay__chip-copy">{row.description}</span>
                  </button>
                ))}
              </div>
            </section>
          </div>

          <div className="settings-overlay__column">
            <section className="settings-overlay__section">
              <div className="settings-overlay__section-heading">
                <h2 className="settings-overlay__section-title">Theme</h2>
                <p className="settings-overlay__section-copy">
                  Theme remains shared across the whole dashboard.
                </p>
              </div>
              <div className="settings-overlay__toggle-row">
                <div className="settings-overlay__toggle-copy">
                  <strong>{theme === "dark" ? "Dark mode" : "Light mode"}</strong>
                  <span>Switch between the two dashboard themes.</span>
                </div>
                <button
                  type="button"
                  className="settings-overlay__button"
                  onClick={toggleTheme}
                >
                  {theme === "dark" ? "Use light" : "Use dark"}
                </button>
              </div>
            </section>

            <section className="settings-overlay__section">
              <div className="settings-overlay__section-heading">
                <h2 className="settings-overlay__section-title">Account</h2>
                <p className="settings-overlay__section-copy">{accountSummary}</p>
              </div>

              <AccountCard
                title={user.username}
                subtitle={user.displayName || "Roblox account"}
                status={robloxLinked ? "Linked" : "Not linked"}
                avatarUrl={user.avatarUrl}
                fallback={(user.username?.charAt(0) ?? "?").toUpperCase()}
                actions={
                  robloxLinked ? (
                    <>
                      <button
                        type="button"
                        className="settings-overlay__button"
                        onClick={() => {
                          window.location.href = robloxLoginUrl;
                        }}
                      >
                        Change
                      </button>
                      <button
                        type="button"
                        className="settings-overlay__button settings-overlay__button--danger"
                        disabled={unlinkingRoblox}
                        onClick={handleUnlinkRoblox}
                      >
                        {unlinkingRoblox ? "Unlinking..." : "Unlink"}
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      className="settings-overlay__button settings-overlay__button--primary"
                      onClick={() => {
                        window.location.href = robloxLoginUrl;
                      }}
                    >
                      Link Roblox
                    </button>
                  )
                }
              />

              <AccountCard
                title={discordDisplay}
                subtitle={discordHandle}
                status={discordLinked ? "Linked" : "Not linked"}
                avatarUrl={discordProfile?.avatarUrl}
                fallback={(discordDisplay?.charAt(0) ?? "?").toUpperCase()}
                actions={
                  discordLinked ? (
                    <>
                      <button
                        type="button"
                        className="settings-overlay__button"
                        onClick={() => {
                          localStorage.removeItem("user");
                          window.location.href = discordLoginUrl;
                        }}
                      >
                        Change
                      </button>
                      <button
                        type="button"
                        className="settings-overlay__button settings-overlay__button--danger"
                        disabled={unlinkingDiscord}
                        onClick={handleUnlinkDiscord}
                      >
                        {unlinkingDiscord ? "Unlinking..." : "Unlink"}
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      className="settings-overlay__button settings-overlay__button--primary"
                      onClick={() => {
                        localStorage.removeItem("user");
                        window.location.href = discordLoginUrl;
                      }}
                    >
                      Link Discord
                    </button>
                  )
                }
              />

              {error ? (
                <p className="settings-overlay__error" role="alert">
                  {error}
                </p>
              ) : null}

              <div className="settings-overlay__muted-panel">
                <strong>Session</strong>
                <span className="muted small">
                  Use this area for account-level actions instead of the header
                  dropdown.
                </span>
                <div className="settings-overlay__footer">
                  {canOpenAdmin ? (
                    <button
                      type="button"
                      className="settings-overlay__button"
                      onClick={() => navigate("/admin/users")}
                    >
                      Account Admin
                    </button>
                  ) : <span />}
                  <button
                    type="button"
                    className="settings-overlay__button settings-overlay__button--danger"
                    onClick={() => void handleLogout()}
                  >
                    Log out
                  </button>
                </div>
              </div>
            </section>
          </div>
        </div>
      </section>
    </div>
  );
};

export default SettingsOverlay;
