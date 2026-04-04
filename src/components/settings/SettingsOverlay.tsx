import React, { useMemo, useState } from "react";
import {
  Bell,
  LayoutPanelLeft,
  LogOut,
  MoonStar,
  Shield,
  UserCircle2,
  X,
  type LucideIcon,
} from "lucide-react";
import {
  useLocation,
  useNavigate,
  type Location,
} from "react-router-dom";
import { useAuth } from "../../AuthGate";
import {
  useDashboardPreferences,
  type NotificationCategory,
} from "../../DashboardPreferencesContext";
import { useTheme } from "../../ThemeContext";
import "./SettingsOverlay.css";

const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL || "https://api.netransit.net";

type SettingsSectionId =
  | "general"
  | "notifications"
  | "appearance"
  | "account";

type SettingsSection = {
  id: SettingsSectionId;
  label: string;
  icon: LucideIcon;
  description: string;
};

const sections: SettingsSection[] = [
  {
    id: "general",
    label: "General",
    icon: LayoutPanelLeft,
    description: "List density, server detail level, and workspace defaults.",
  },
  {
    id: "notifications",
    label: "Notifications",
    icon: Bell,
    description: "Control the live event stack on the main dashboard.",
  },
  {
    id: "appearance",
    label: "Theme",
    icon: MoonStar,
    description: "Theme behavior and dashboard presentation settings.",
  },
  {
    id: "account",
    label: "Account",
    icon: UserCircle2,
    description: "Linked accounts, admin access, and session actions.",
  },
];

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
    <div className="settings-overlay__account-identity">
      <div className="settings-overlay__account-avatar">
        {avatarUrl ? <img src={avatarUrl} alt={`${title} avatar`} /> : fallback}
      </div>
      <div className="settings-overlay__account-meta">
        <p className="settings-overlay__account-name">{title}</p>
        <p className="settings-overlay__account-subtitle">{subtitle}</p>
      </div>
    </div>
    <div className="settings-overlay__account-side">
      <p className="settings-overlay__account-status">{status}</p>
      <div className="settings-overlay__account-actions">{actions}</div>
    </div>
  </div>
);

const SettingsOverlay: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { theme, toggleTheme } = useTheme();
  const { user, logout, unlinkDiscord, unlinkRoblox } = useAuth();
  const {
    compactLists,
    detailedServerView,
    notificationsVisible,
    notificationCategories,
    setCompactLists,
    setDetailedServerView,
    setNotificationsVisible,
    setNotificationCategoryEnabled,
  } = useDashboardPreferences();
  const [activeSection, setActiveSection] =
    useState<SettingsSectionId>("general");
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
  const canOpenAdmin = (user?.permissions.administration ?? 0) >= 6;

  const activeSectionMeta =
    sections.find((section) => section.id === activeSection) ?? sections[0];

  const accountSummary = useMemo(
    () => [
      `${robloxLinked ? "Roblox linked" : "Roblox not linked"}`,
      `${discordLinked ? "Discord linked" : "Discord not linked"}`,
    ].join(" · "),
    [discordLinked, robloxLinked]
  );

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
        <button
          type="button"
          className="settings-overlay__close"
          onClick={closeOverlay}
          aria-label="Close settings"
        >
          <X size={18} />
        </button>

        <div className="settings-overlay__shell">
          <aside className="settings-overlay__sidebar">
            <div className="settings-overlay__brand">
              <p className="eyebrow" style={{ margin: 0 }}>
                Dashboard Preferences
              </p>
              <h1 className="settings-overlay__title">Settings</h1>
              <p className="settings-overlay__subtitle">
                Adjust NetDash workspace behavior, live alerts, appearance, and
                linked account controls.
              </p>
            </div>

            <nav className="settings-overlay__nav" aria-label="Settings sections">
              {sections.map((section) => {
                const Icon = section.icon;
                const active = activeSection === section.id;
                return (
                  <button
                    key={section.id}
                    type="button"
                    className={`settings-overlay__nav-item${
                      active ? " settings-overlay__nav-item--active" : ""
                    }`}
                    onClick={() => setActiveSection(section.id)}
                  >
                    <Icon size={16} />
                    <span>{section.label}</span>
                  </button>
                );
              })}
            </nav>
          </aside>

          <div className="settings-overlay__main">
            <header className="settings-overlay__content-header">
              <div>
                <p className="settings-overlay__content-label">
                  {activeSectionMeta.label}
                </p>
                <p className="settings-overlay__content-copy">
                  {activeSectionMeta.description}
                </p>
              </div>
            </header>

            <div className="settings-overlay__content">
              {activeSection === "general" ? (
                <section className="settings-overlay__section">
                  <div className="settings-overlay__section-heading">
                    <h2>Workspace</h2>
                    <p>
                      Keep the server and player indexes dense without splitting
                      layout logic away from the shared dashboard shell.
                    </p>
                  </div>
                  <div className="settings-overlay__toggle-grid">
                    <div className="settings-overlay__toggle-row">
                      <div className="settings-overlay__toggle-copy">
                        <strong>Compact List Mode</strong>
                        <span>
                          Use denser rows on the players page and inside server
                          listings.
                        </span>
                      </div>
                      <Switch
                        checked={compactLists}
                        onClick={() => setCompactLists(!compactLists)}
                        ariaLabel="Toggle compact list mode"
                      />
                    </div>
                    <div className="settings-overlay__toggle-row">
                      <div className="settings-overlay__toggle-copy">
                        <strong>Detailed Server View</strong>
                        <span>
                          Keep the role breakdown and expanded server summary
                          cards visible in the main server list.
                        </span>
                      </div>
                      <Switch
                        checked={detailedServerView}
                        onClick={() =>
                          setDetailedServerView(!detailedServerView)
                        }
                        ariaLabel="Toggle detailed server view"
                      />
                    </div>
                  </div>
                </section>
              ) : null}

              {activeSection === "notifications" ? (
                <section className="settings-overlay__section">
                  <div className="settings-overlay__section-heading">
                    <h2>Live Notifications</h2>
                    <p>
                      Main-dashboard notifications only. Category filtering
                      stays scoped to the currently selected server.
                    </p>
                  </div>
                  <div className="settings-overlay__toggle-row">
                    <div className="settings-overlay__toggle-copy">
                      <strong>Show Notification Bar</strong>
                      <span>
                        Keep the bottom-right notification stack enabled on the
                        main dashboard.
                      </span>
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
                        <span className="settings-overlay__chip-title">
                          {row.title}
                        </span>
                        <span className="settings-overlay__chip-copy">
                          {row.description}
                        </span>
                      </button>
                    ))}
                  </div>
                </section>
              ) : null}

              {activeSection === "appearance" ? (
                <section className="settings-overlay__section">
                  <div className="settings-overlay__section-heading">
                    <h2>Appearance</h2>
                    <p>
                      Theme remains shared across the full dashboard shell.
                    </p>
                  </div>
                  <div className="settings-overlay__toggle-row">
                    <div className="settings-overlay__toggle-copy">
                      <strong>Dark Mode</strong>
                      <span>
                        Switch between the two shared dashboard themes with one
                        toggle.
                      </span>
                    </div>
                    <Switch
                      checked={theme === "dark"}
                      onClick={toggleTheme}
                      ariaLabel="Toggle dark mode"
                    />
                  </div>
                </section>
              ) : null}

              {activeSection === "account" ? (
                <section className="settings-overlay__section">
                  <div className="settings-overlay__account-summary">
                    <strong>{accountSummary}</strong>
                    <span>
                      Linked account actions live here instead of the header
                      menu.
                    </span>
                  </div>

                  <div className="settings-overlay__account-stack">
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
                  </div>

                  <div className="settings-overlay__session-actions">
                    {canOpenAdmin ? (
                      <div className="settings-overlay__session-card">
                        <div className="settings-overlay__session-copy">
                          <Shield size={16} />
                          <div>
                            <strong>Admin</strong>
                            <span>
                              Open account-level admin tools when available.
                            </span>
                          </div>
                        </div>
                        <button
                          type="button"
                          className="settings-overlay__button"
                          onClick={() => navigate("/admin/users")}
                        >
                          Account Admin
                        </button>
                      </div>
                    ) : null}

                    <div className="settings-overlay__session-card">
                      <div className="settings-overlay__session-copy">
                        <LogOut size={16} />
                        <div>
                          <strong>Session</strong>
                          <span>Sign out of the current NetDash session.</span>
                        </div>
                      </div>
                      <button
                        type="button"
                        className="settings-overlay__button settings-overlay__button--danger"
                        onClick={() => void handleLogout()}
                      >
                        Log out
                      </button>
                    </div>
                  </div>

                  {error ? (
                    <p className="settings-overlay__error" role="alert">
                      {error}
                    </p>
                  ) : null}
                </section>
              ) : null}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};

export default SettingsOverlay;
