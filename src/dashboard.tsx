import React, { useEffect, useState, useCallback, useRef } from "react";
import { Link } from "react-router-dom";
import { useAuth, type AuthUser } from "./AuthGate";
import LiveMap from "./LiveMap";
import { ModActionButton } from "./components/moderation/ModActionButton";
import AppShell from "./components/AppShell";
import { nameColorForPlayer } from "./utils/nameColor";
import { Avatar } from "./components/Avatar";
import ServerModerationModal from "./components/ServerModerationModal";
import PlayerStats from "./components/PlayerStats";

type Summary = {
  onlineTotal: number;
  onlineByRole?: Record<string, number>;
  serversOnline: number;
  lastUpdated: string | null;
};

export type PlayerPosition = {
  worldX: number | null;
  worldZ: number | null;
  mapX: number | null;
  mapY: number | null;
};

export type Player = {
  userId: number;
  username: string;
  displayName: string;
  role: string;
  team: string;
  teamColor: string | null;
  rank: string | null;
  miles?: number | null;
  speedMph?: number | null;
  speed?: number | null;
  gameMiles?: number | null;
  vehicle?: string | number | null;
  routeCode?: string | null;
  currentStopCode?: string | null;
  stopsServed?: number | null;
  freedriveEnabled?: boolean | null;
  cash: number | null;
  status: string;
  joinedAt: string;
  position?: PlayerPosition | null;
};

export type Server = {
  serverId: string;
  placeId: number | null;
  jobId: string | null;
  updatedAt: string;
  players: Player[];
};

export type GameState = {
  servers: Server[];
  lastUpdated: string | null;
};

type SummaryResponse = Summary;
type PlayersResponse = GameState;
export type PlayerRow = Player & { serverId: string };

type ThumbnailItem = {
  targetId: number;
  state: string;
  imageUrl: string;
  version: string;
};

export type ThumbnailResponse = {
  data: ThumbnailItem[];
};

type AvatarProxyResponse = {
  imageUrl: string;
};

const API_BASE = import.meta.env.VITE_API_URL;
const headshotApiUrl = (userId: number) => `${API_BASE}/proxy/avatar/${userId}`;
const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || "https://api.netransit.net";

export const shortenServerId = (id: string) => {
  if (!id) return "-";
  const [, jobId] = id.split(":");
  const value = jobId || id;
  return value.length > 8 ? `${value.slice(0, 8)}...` : value;
};

export const getJoinUrl = (server: Server) => {
  const [placePart, jobPart] = (server.serverId || "").split(":");
  const parsedPlace = placePart?.startsWith("place-")
    ? Number(placePart.replace("place-", ""))
    : Number(placePart);
  const placeId = server.placeId ?? (Number.isFinite(parsedPlace) ? parsedPlace : null);
  const jobId = server.jobId ?? jobPart;
  if (!placeId || !jobId) return null;
  return `roblox://experiences/start?placeId=${placeId}&gameInstanceId=${jobId}`;
};

export const getRoleFromRank = (rank?: string | number | null): string | null => {
  const numeric = typeof rank === "number" ? rank : Number(rank);
  if (Number.isFinite(numeric)) {
    if (numeric >= 235 && numeric <= 255) return "Administration";
    if (numeric === 123) return "Lead Supervisor";
    if (numeric >= 121 && numeric <= 122) return "Supervisor";
  }

  const r = String(rank ?? "").toLowerCase();
  if (!r) return null;
  if (r.includes("administration") || r.includes("admin")) return "Administration";
  if (r.includes("lead supervisor")) return "Lead Supervisor";
  if (r.includes("supervisor")) return "Supervisor";
  if (r.includes("founder")) return "Founder";
  if (r.includes("chief of staff")) return "Chief of Staff";
  if (r.includes("developer")) return "Developer";
  return null;
};

export const getStaffHighlight = (rank?: string | null): { color?: string; icon?: string } => {
  const role = getRoleFromRank(rank);
  const color = nameColorForPlayer({ groupRank: rank ? Number(rank) : undefined, role });
  if (!role) return { color };

  if (role === "Administration" || role === "Founder") {
    return { color: color ?? "#ef4444", icon: "👑" };
  }
  if (role === "Chief of Staff") {
    return { color: color ?? "#38bdf8", icon: "👔" };
  }
  if (role === "Developer") {
    return { color: color ?? "#f97316", icon: "🔧" };
  }
  if (role === "Lead Supervisor") {
    return { color: color ?? "#22c55e", icon: "🛡" };
  }
  if (role === "Supervisor") {
    return { color: color ?? "#22c55e", icon: "🛡" };
  }

  return { color };
};

const DashboardPage: React.FC = () => {
  const { user, logout, unlinkDiscord, unlinkRoblox } = useAuth();
  const [summary, setSummary] = useState<SummaryResponse | null>(null);
  const [playersState, setPlayersState] = useState<PlayersResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [avatarMap, setAvatarMap] = useState<Record<number, string>>({});
  const [selectedServerId, setSelectedServerId] = useState<string | null>(null);
  const DEFAULT_SPLIT = 0.34;
  const SPLIT_KEY = "netdash.split.main";
  const clampSplit = (value: number) => Math.min(0.55, Math.max(0.18, value));
  const [split, setSplit] = useState(() => {
    try {
      const saved = localStorage.getItem(SPLIT_KEY);
      const parsed = saved ? Number(saved) : NaN;
      if (Number.isFinite(parsed)) return clampSplit(parsed);
    } catch {
      // ignore storage errors
    }
    return DEFAULT_SPLIT;
  }); // fraction of width for player list
  const [dragging, setDragging] = useState(false);
  const resizeHandleRef = useRef<HTMLDivElement | null>(null);
  const pointerIdRef = useRef<number | null>(null);
  const resizeRafRef = useRef<number | null>(null);
  const [resizeTick, setResizeTick] = useState(0);
  const contentGridRef = useRef<HTMLDivElement | null>(null);
  const [highlightedPlayerId, setHighlightedPlayerId] = useState<number | null>(null);
  const [selectionSource, setSelectionSource] = useState<"map" | "list" | null>(null);
  const [modServerId, setModServerId] = useState<string | null>(null);
  const [modServerName, setModServerName] = useState<string>("");
  const [isMapFullscreen, setIsMapFullscreen] = useState(false);
  const applySelection = useCallback(
    (source: "map" | "list", valueOrUpdater: number | null | ((prev: number | null) => number | null)) => {
      setSelectionSource(source);
      setHighlightedPlayerId((prev) =>
        typeof valueOrUpdater === "function"
          ? (valueOrUpdater as (p: number | null) => number | null)(prev)
          : valueOrUpdater
      );
    },
    []
  );
  const handleSelectPlayerFromMap = useCallback(
    (valueOrUpdater: number | null | ((prev: number | null) => number | null)) =>
      applySelection("map", valueOrUpdater),
    [applySelection]
  );
  const handleSelectPlayerFromRow = useCallback(
    (playerId: number) => applySelection("list", (current) => (current === playerId ? null : playerId)),
    [applySelection]
  );

  if (!user) {
    return (
      <div className="dashboard">
        <style>{globalStyles}</style>
        <p className="muted" style={{ textAlign: "center" }}>
          Loading...
        </p>
      </div>
    );
  }

  if (!user.permissions.canSeeDashboard) {
    return (
      <AccessDeniedPage user={user} onUnlinkDiscord={unlinkDiscord} onUnlinkRoblox={unlinkRoblox} />
    );
  }

  useEffect(() => {
    if (!user?.permissions?.canSeeDashboard) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    const controller = new AbortController();

    const load = async () => {
      setError(null);
      try {
        const [summaryRes, playersRes] = await Promise.all([
          fetch(`${API_BASE}/dashboard/summary`, {
            signal: controller.signal,
            cache: "no-store",
            credentials: "include",
          }),
          fetch(`${API_BASE}/dashboard/players`, {
            signal: controller.signal,
            cache: "no-store",
            credentials: "include",
          }),
        ]);

        if (summaryRes.status === 401 || playersRes.status === 401) {
          await logout();
          return;
        }

        if (!summaryRes.ok || !playersRes.ok) {
          throw new Error("Failed to load dashboard data");
        }

        const [summaryData, playersData] = (await Promise.all([
          summaryRes.json(),
          playersRes.json(),
        ])) as [SummaryResponse, PlayersResponse];

        if (cancelled) return;
        setSummary(summaryData);
        setPlayersState(playersData);
        setSelectedServerId((prev) => prev ?? playersData?.servers?.[0]?.serverId ?? null);
      } catch (err) {
        if (cancelled) return;
        const message = err instanceof Error ? err.message : "Unknown error";
        setError(message);
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    load();
    const interval = setInterval(load, 5000);
    return () => {
      cancelled = true;
      clearInterval(interval);
      controller.abort();
    };
  }, [logout, user?.permissions?.canSeeDashboard]);

  // Utility to fetch a single headshot URL using backend proxy
  const fetchHeadshotUrl = async (userId: number): Promise<string | null> => {
    try {
      const url = headshotApiUrl(userId);
      const res = await fetch(url, {
        cache: "no-store",
        headers: { accept: "application/json" },
        credentials: "include",
      });
      if (res.status === 401) {
        await logout();
        return null;
      }
      if (!res.ok) return null;
      const json: AvatarProxyResponse = await res.json();
      return json.imageUrl || null;
    } catch (e) {
      return null;
    }
  };

  // Fetch avatar URLs for unique userIds using the utility above
  useEffect(() => {
    if (!playersState?.servers?.length) return;
    const userIds = Array.from(
      new Set(
        playersState.servers.flatMap((s) =>
          (s.players || []).map((p) => p.userId).filter(Boolean)
        )
      )
    ).filter((id) => avatarMap[id] === undefined);
    if (userIds.length === 0) return;

    let cancelled = false;
    const load = async () => {
      const entries = await Promise.all(
        userIds.map(async (id) => {
          const url = await fetchHeadshotUrl(id);
          return [id, url] as const;
        })
      );
      if (cancelled) return;
      const next: Record<number, string> = {};
      entries.forEach(([id, url]) => {
        if (url) next[id] = url;
      });
      if (Object.keys(next).length) {
        setAvatarMap((prev) => ({ ...prev, ...next }));
      }
    };

    load();
    return () => {
      cancelled = true;
    };
  }, [playersState, avatarMap]);

  const formatDate = (value: string | null | undefined) => {
    if (!value) return "-";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return value;
    return new Intl.DateTimeFormat("en-US", {
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
      second: "2-digit",
      hour12: true,
    }).format(date);
  };

  const avatarUrl = (userId: number) => avatarMap[userId] || headshotApiUrl(userId);
  const canModerateServers = !!user?.permissions?.canModerate;
  const handleSelectServer = useCallback((id: string) => setSelectedServerId(id), []);
  const scheduleResize = useCallback(() => {
    if (resizeRafRef.current !== null) return;
    resizeRafRef.current = requestAnimationFrame(() => {
      resizeRafRef.current = null;
      setResizeTick((tick) => tick + 1);
    });
  }, []);

  const handleStartDrag = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(true);
    pointerIdRef.current = e.pointerId;
    resizeHandleRef.current?.setPointerCapture(e.pointerId);
  }, []);

  const handleResetSplit = useCallback(() => {
    setSplit(DEFAULT_SPLIT);
    scheduleResize();
  }, [DEFAULT_SPLIT, scheduleResize]);
  const roleEntries = summary?.onlineByRole ? Object.entries(summary.onlineByRole) : [];

  useEffect(() => {
    if (!dragging) return;
    const onMove = (e: PointerEvent) => {
      if (pointerIdRef.current !== null && e.pointerId !== pointerIdRef.current) return;
      if (!contentGridRef.current) return;
      const rect = contentGridRef.current.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const ratio = x / rect.width;
      const clamped = clampSplit(ratio);
      setSplit(clamped);
      scheduleResize();
    };
    const onUp = (e: PointerEvent) => {
      if (pointerIdRef.current !== null && e.pointerId !== pointerIdRef.current) return;
      setDragging(false);
      if (resizeHandleRef.current && pointerIdRef.current !== null) {
        try {
          resizeHandleRef.current.releasePointerCapture(pointerIdRef.current);
        } catch {
          // ignore capture release errors
        }
      }
      pointerIdRef.current = null;
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
  }, [dragging, scheduleResize]);

  useEffect(() => {
    try {
      localStorage.setItem(SPLIT_KEY, String(split));
    } catch {
      // ignore storage errors
    }
  }, [split]);

  useEffect(() => {
    return () => {
      if (resizeRafRef.current !== null) {
        cancelAnimationFrame(resizeRafRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!highlightedPlayerId) return;
    const row = document.querySelector(`[data-userid="${highlightedPlayerId}"]`);
    if (row instanceof HTMLElement) {
      row.scrollIntoView({ block: "nearest" });
    }
  }, [highlightedPlayerId]);

  return (
    <AppShell
      headerProps={{ activeTab: "main", showLiveDot: true, liveLabel: loading ? "Syncing" : "Live", title: "Operations Pulse" }}
      styles={globalStyles}
    >
      {error && <div className="alert">Error: {error}</div>}

      <section className="stats">
        <StatCard
          label="Players Online"
          value={summary?.onlineTotal ?? 0}
          accent="var(--accent-green)"
        />
        <StatCard
          label="Servers Online"
          value={summary?.serversOnline ?? 0}
          accent="var(--accent-blue)"
        />
        <StatCard
          label="Last Updated"
          value={formatDate(summary?.lastUpdated)}
          accent="var(--accent-purple)"
        />
      </section>

      <section className="panel">
        <div className="panel-header">
          <h2>Online by Role</h2>
          <p className="muted">Snapshot of active roles across all servers.</p>
        </div>
        <div className="role-grid">
          {roleEntries.length > 0 &&
            roleEntries.map(([role, count]) => (
              <div key={role} className="role-card">
                <span className="role-name">{role}</span>
                <span className="role-count">{count}</span>
              </div>
            ))}
          {!loading && roleEntries.length === 0 && (
            <p className="muted">No role data available.</p>
          )}
        </div>
      </section>

      <div
        className="content-grid"
        ref={contentGridRef}
        style={{
          gridTemplateColumns: `minmax(240px, ${split}fr) 14px minmax(0, ${(1 - split).toFixed(
            2
          )}fr)`,
        }}
      >
        <section className="panel panel-servers">
          <div className="panel-header">
            <h2>Servers & Players</h2>
            <p className="muted">Players grouped by the servers they are on.</p>
          </div>
          <div className="server-grid">
            {loading && <p className="muted">Loading servers...</p>}
            {!loading && (!playersState?.servers || playersState.servers.length === 0) && (
              <p className="muted">No servers online right now.</p>
            )}
            {!loading &&
              playersState?.servers?.map((server) => {
                const joinUrl = getJoinUrl(server);
                const isSelected = selectedServerId === server.serverId;
                return (
                  <div className={`server-card ${isSelected ? "server-card-selected" : ""}`} key={server.serverId}>
                    <div className="server-header">
                      <div>
                        <p className="muted">Server</p>
                        <h3>{shortenServerId(server.serverId)}</h3>
                        <p className="muted small">Updated {formatDate(server.updatedAt)}</p>
                      </div>
                      <div className="server-actions">
                        <button className="view-map" onClick={() => handleSelectServer(server.serverId)}>
                          View Map
                        </button>
                        {canModerateServers && (
                          <button
                            className="view-map"
                            onClick={() => {
                              setModServerId(server.serverId);
                              setModServerName(shortenServerId(server.serverId));
                            }}
                          >
                            Tools
                          </button>
                        )}
                        {joinUrl ? (
                          <a className="join-button" href={joinUrl}>
                            Join
                          </a>
                        ) : (
                          <span className="muted small">Join unavailable</span>
                        )}
                      </div>
                    </div>
                    <div className="player-list player-list--scroll">
                        {server.players && server.players.length > 0 ? (
                          server.players.map((player) => {
                            const isHighlighted = highlightedPlayerId === player.userId;
                            const { color: usernameColor, icon: roleIcon } = getStaffHighlight(
                              player.rank
                            );
                            const milesSource =
                              typeof player.gameMiles === "number"
                                ? player.gameMiles
                                : typeof player.miles === "number"
                                  ? player.miles
                                  : 0;
                            const speedSource =
                              typeof player.speed === "number"
                                ? player.speed
                                : typeof player.speedMph === "number"
                                  ? player.speedMph
                                  : null;
                            return (
                              <div
                                className={`player-row ${isHighlighted ? "player-row--selected" : ""}`}
                                key={`${server.serverId}-${player.userId}`}
                                data-userid={player.userId}
                                onClick={() => {
                                  handleSelectServer(server.serverId);
                                  handleSelectPlayerFromRow(player.userId);
                                }}
                              >
                                <div className="player-main">
                                  <Avatar
                                    src={avatarUrl(player.userId)}
                                    alt={`${player.username} avatar`}
                                    className="avatar"
                                  />
                                <div>
                                  <Link
                                    to={`/players/${player.userId}`}
                                    className={`username-link ${
                                      isHighlighted ? "username-link--selected" : ""
                                    }`}
                                    style={usernameColor ? { color: usernameColor } : undefined}
                                    onClick={(event) => event.stopPropagation()}
                                  >
                                    {roleIcon && (
                                      <span className="role-icon" aria-hidden="true">
                                        {roleIcon}
                                      </span>
                                    )}
                                    {player.username}
                                  </Link>
                                  <p className="muted small">{player.displayName}</p>
                                </div>
                              </div>
                              <div className="player-actions">
                                <ModActionButton player={player} serverId={server.serverId} />
                              </div>
                              <PlayerStats
                                miles={milesSource}
                                cash={player.cash ?? null}
                                vehicleId={player.vehicle ?? null}
                                speedMph={speedSource}
                                routeCode={player.routeCode ?? null}
                                serviceName={
                                  player.freedriveEnabled ? "Freedrive" : null
                                }
                              />
                            </div>
                          );
                        })
                      ) : (
                        <p className="muted">No players in this server.</p>
                      )}
                    </div>
                  </div>
                );
              })}
          </div>
        </section>

        <div
          className={`resize-handle ${dragging ? "dragging" : ""}`}
          ref={resizeHandleRef}
          onPointerDown={handleStartDrag}
          onDoubleClick={handleResetSplit}
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize panels"
        />

        <section className="panel map-panel">
          <div className="panel-header">
            <h2>Live Map</h2>
            <p className="muted">Player positions (select server).</p>
          </div>
          <LiveMap
            servers={playersState?.servers || []}
            selectedServerId={selectedServerId}
            onSelect={handleSelectServer}
            highlightedPlayerId={highlightedPlayerId}
            onSelectPlayer={handleSelectPlayerFromMap}
            followSelected={selectionSource === "list"}
            resizeKey={resizeTick}
            isFullscreen={isMapFullscreen}
            onToggleFullscreen={() => setIsMapFullscreen((v) => !v)}
            onExitFullscreen={() => setIsMapFullscreen(false)}
            formatServerId={shortenServerId}
          />
        </section>
      </div>
      <ServerModerationModal
        isOpen={modServerId !== null}
        onClose={() => setModServerId(null)}
        serverId={modServerId ?? ""}
        serverName={modServerName}
      />
    </AppShell>
  );
};

const StatCard: React.FC<{ label: string; value: number | string; accent: string }> = ({
  label,
  value,
  accent,
}) => {
  return (
    <div className="stat-card">
      <div className="stat-indicator" style={{ background: accent }} />
      <div>
        <p className="muted">{label}</p>
        <p className="stat-value">{value}</p>
      </div>
    </div>
  );
};

export const globalStyles = `
  @import url('https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@400;500;600;700&display=swap');

  :root {
    --bg: radial-gradient(circle at 15% 20%, #162240 0, transparent 30%), radial-gradient(circle at 85% 0%, #1b2a4f 0, transparent 25%), #0b0f1e;
    --panel: #11182d;
    --panel-strong: #0c1225;
    --text: #eaf0ff;
    --muted: #7d8cab;
    --border: #1f2740;
    --accent-blue: linear-gradient(120deg, #2ca7ff, #4b7cff);
    --accent-green: linear-gradient(120deg, #4ad295, #2ea17c);
    --accent-purple: linear-gradient(120deg, #9b8cff, #6a6adf);
    --shadow: 0 10px 30px rgba(0, 0, 0, 0.35);
  }

  .theme-light {
    --bg: #f4f6fb;
    --panel: #ffffff;
    --panel-strong: #f6f7fb;
    --text: #0b0f1e;
    --muted: #4b5563;
    --border: #d0d7e3;
    --accent-blue: linear-gradient(120deg, #2ca7ff, #4b7cff);
    --accent-green: linear-gradient(120deg, #4ad295, #2ea17c);
    --accent-purple: linear-gradient(120deg, #9b8cff, #6a6adf);
    --shadow: 0 8px 24px rgba(0, 0, 0, 0.12);
  }

  * { box-sizing: border-box; }
  body {
    margin: 0;
    font-family: 'Space Grotesk', 'Segoe UI', sans-serif;
    background: var(--bg);
    color: var(--text);
  }

  .dashboard {
    min-height: 100vh;
    padding: 32px clamp(16px, 3vw, 64px);
    background: var(--bg);
  }

  .header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    margin-bottom: 24px;
  }

  .top-nav {
    display: inline-flex;
    gap: 8px;
    margin-top: 8px;
  }

  .nav-link {
    padding: 8px 12px;
    border-radius: 10px;
    border: 1px solid var(--border);
    background: rgba(255,255,255,0.04);
    color: var(--text);
    cursor: pointer;
  }

  .nav-link--active {
    background: rgba(76, 169, 255, 0.18);
    border-color: rgba(76, 169, 255, 0.6);
  }

  .eyebrow {
    text-transform: uppercase;
    letter-spacing: 0.12em;
    font-size: 12px;
    color: var(--muted);
    margin: 0 0 6px 0;
  }

  h1 {
    margin: 0;
    font-size: clamp(28px, 4vw, 40px);
    line-height: 1.1;
  }

  h2 {
    margin: 0;
    font-size: 18px;
  }

  h3 {
    margin: 4px 0 2px 0;
    font-size: 16px;
  }

  .status-chip {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    padding: 10px 14px;
    background: var(--panel);
    border: 1px solid var(--border);
    border-radius: 999px;
    box-shadow: var(--shadow);
  }

  .dot {
    width: 10px;
    height: 10px;
    border-radius: 50%;
    background: linear-gradient(120deg, #4ad295, #2ea17c);
    box-shadow: 0 0 12px #2ea17c;
  }

  .header-right {
    display: flex;
    align-items: center;
    gap: 12px;
  }

  .account-menu {
    position: relative;
  }

  .account-trigger {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    padding: 8px 10px;
    border-radius: 999px;
    background: var(--panel);
    border: 1px solid var(--border);
    color: var(--text);
    cursor: pointer;
    box-shadow: var(--shadow);
  }

  .account-avatar {
    width: 28px;
    height: 28px;
    border-radius: 50%;
    object-fit: cover;
    border: 1px solid var(--border);
  }

  .avatar-fallback {
    width: 28px;
    height: 28px;
    border-radius: 50%;
    display: grid;
    place-items: center;
    background: #1f2740;
    border: 1px solid var(--border);
    font-weight: 700;
    color: var(--text);
  }

  .account-name {
    font-weight: 600;
  }

  .account-dropdown {
    position: absolute;
    right: 0;
    top: calc(100% + 8px);
    background: var(--panel);
    border: 1px solid var(--border);
    border-radius: 12px;
    box-shadow: var(--shadow);
    overflow: hidden;
    min-width: 160px;
    z-index: 50;
  }

  .account-item {
    width: 100%;
    padding: 10px 12px;
    background: transparent;
    color: var(--text);
    border: none;
    text-align: left;
    cursor: pointer;
  }

  .account-item:hover {
    background: rgba(255,255,255,0.05);
  }

  .stats {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
    gap: 16px;
    margin-bottom: 24px;
  }

  .content-grid {
    display: grid;
    grid-template-columns: minmax(240px, 0.35fr) 12px minmax(0, 0.65fr);
    gap: 12px;
    align-items: stretch;
    position: relative;
  }

  .stat-card {
    display: grid;
    grid-template-columns: auto 1fr;
    gap: 12px;
    align-items: center;
    padding: 16px;
    background: var(--panel);
    border-radius: 16px;
    border: 1px solid var(--border);
    box-shadow: var(--shadow);
  }

  .stat-indicator {
    width: 8px;
    height: 56px;
    border-radius: 6px;
  }

  .stat-value {
    margin: 4px 0 0 0;
    font-size: 24px;
    font-weight: 600;
  }

  .panel {
    background: linear-gradient(180deg, var(--panel), var(--panel-strong));
    border: 1px solid var(--border);
    border-radius: 16px;
    padding: 20px;
    margin-bottom: 20px;
    box-shadow: var(--shadow);
  }

  .content-grid .panel {
    margin-bottom: 0;
    height: auto;
    align-self: start;
    min-height: 0;
  }

  .panel-servers {
    display: flex;
    flex-direction: column;
    height: calc(100vh - 240px);
    overflow: hidden;
  }

  .panel-header {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: 12px;
    margin-bottom: 12px;
  }

  .muted {
    color: var(--muted);
    margin: 0;
    font-size: 14px;
  }

  .role-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));
    gap: 12px;
  }

  .role-card {
    padding: 14px 16px;
    background: rgba(255, 255, 255, 0.03);
    border: 1px solid var(--border);
    border-radius: 12px;
    display: flex;
    justify-content: space-between;
    align-items: center;
  }

  .role-name {
    font-weight: 500;
  }

  .role-count {
    font-size: 20px;
    font-weight: 600;
  }

  .server-grid {
    display: grid;
    grid-template-columns: 1fr;
    gap: 10px;
    flex: 1;
    min-height: 0;
    overflow-y: auto;
  }

  .server-card {
    background: rgba(255, 255, 255, 0.03);
    border: 1px solid var(--border);
    border-radius: 14px;
    padding: 12px;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .server-card-selected {
    border-color: var(--accent-blue);
    box-shadow: 0 0 0 1px rgba(76, 169, 255, 0.3), var(--shadow);
  }

  .map-panel {
    display: flex;
    flex-direction: column;
    gap: 12px;
    align-self: stretch;
    min-height: 520px;
    height: 100%;
    min-width: 0;
  }

  .map-wrapper {
    width: 100%;
    max-width: 100%;
    height: 100%;
    display: flex;
    flex-direction: column;
    gap: 10px;
    justify-content: flex-start;
    align-items: stretch;
    min-height: 0;
  }

  .map-container {
    width: 100%;
    height: 100%;
    min-height: 0;
    min-width: 0;
    flex: 1 1 auto;
    overflow: hidden;
    position: relative;
    background: #000;
    border: 1px solid var(--border);
    border-radius: 12px;
    box-shadow: var(--shadow);
  }

  .map-toolbar {
    display: flex;
    align-items: center;
    gap: 8px;
    flex: 0 0 auto;
  }

  .map-select {
    background: rgba(255, 255, 255, 0.05);
    color: var(--text);
    border: 1px solid var(--border);
    border-radius: 8px;
    padding: 8px 10px;
  }

  .map-viewport {
    position: relative;
    width: 100%;
    height: 100%;
    min-height: 420px;
    min-width: 0;
    border-radius: 16px;
    display: block;
    overflow: hidden;
    background: #050814;
    overscroll-behavior: contain;
  }

  .live-map-root {
    position: relative;
    width: 100%;
    height: 100%;
    overflow: hidden;
  }

  .maplibre-container {
    position: absolute;
    inset: 0;
    touch-action: none;
  }

  .maplibre-container canvas {
    width: 100%;
    height: 100%;
    display: block;
  }

  .map-tooltip-layer {
    position: absolute;
    inset: 0;
    pointer-events: none;
    z-index: 10;
  }

  .map-overlay-ui {
    position: absolute;
    top: 12px;
    right: 12px;
    z-index: 20;
    pointer-events: auto;
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    gap: 6px;
  }

  .map-inner {
    position: relative;
    width: 100%;
    height: 100%;
    cursor: grab;
    will-change: transform;
  }

  .map-inner:active {
    cursor: grabbing;
  }

  .map-overlay {
    position: absolute;
    inset: 0;
    pointer-events: none;
    z-index: 5;
  }

  .map-dot-wrapper {
    position: absolute;
    pointer-events: auto;
  }

  .map-image {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: cover;
    pointer-events: none;
    user-select: none;
  }

  .map-dot {
    position: absolute;
    border-radius: 50%;
    box-shadow: 0 0 8px rgba(0,0,0,0.5);
    cursor: pointer;
    border: 1px solid #0b0f1e;
  }

  .map-dot.passenger {
    width: 12px;
    height: 12px;
    background: #ffffff !important;
    border-color: #ffffff;
    box-shadow: 0 0 0 rgba(0,0,0,0);
  }

  .map-tooltip {
    position: absolute;
    left: 14px;
    top: 14px;
    background: var(--panel);
    color: var(--text);
    border: 1px solid var(--border);
    border-radius: 10px;
    padding: 10px;
    min-width: 180px;
    z-index: 30;
    box-shadow: var(--shadow);
    pointer-events: none;
  }

  .tooltip-row {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    align-items: center;
    margin-bottom: 4px;
  }

  .map-empty {
    position: absolute;
    inset: 0;
    display: grid;
    place-items: center;
    background: rgba(0,0,0,0.35);
    pointer-events: none;
  }

  .map-controls {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .map-controls button {
    width: 28px;
    height: 28px;
    border-radius: 999px;
    border: 1px solid var(--border);
    background: rgba(10, 16, 40, 0.9);
    color: #fff;
    font-size: 14px;
    display: flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
  }

  .map-controls svg {
    width: 16px;
    height: 16px;
  }

  .map-dot.selected {
    box-shadow: 0 0 0 2px #1d4ed8, 0 0 12px rgba(59,130,246,0.8);
  }

  .map-settings {
    position: relative;
    z-index: 25;
    pointer-events: auto;
    min-width: 180px;
    padding: 10px 12px;
    border-radius: 10px;
    border: 1px solid rgba(148,163,184,0.45);
    background: rgba(15,23,42,0.98);
    box-shadow: 0 18px 40px rgba(0,0,0,0.7);
    font-size: 13px;
  }

  .map-settings-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
  }

  .map-settings select {
    background: #020617;
    border-radius: 999px;
    border: 1px solid rgba(148,163,184,0.6);
    color: #e5e7eb;
    padding: 4px 10px;
    font-size: 13px;
  }

  .map-settings input[type="checkbox"] {
    width: 18px;
    height: 18px;
    accent-color: #4b7cff;
    cursor: pointer;
  }

  .map-fullscreen-overlay {
    position: fixed;
    inset: 0;
    z-index: 999;
    background: radial-gradient(circle at top, rgba(15,23,42,0.95), rgba(2,6,23,0.98));
    display: flex;
    align-items: center;
    justify-content: center;
  }

  .map-fullscreen-inner {
    width: min(96vw, 1600px);
    height: min(90vh, 900px);
    border-radius: 16px;
    overflow: hidden;
    box-shadow: 0 25px 80px rgba(0,0,0,0.6);
    border: 1px solid rgba(148,163,184,0.35);
    background: #020617;
  }

  .map-fullscreen-inner .map-wrapper {
    height: 100%;
    justify-content: flex-start;
  }

  .map-fullscreen-inner .map-container {
    width: 100%;
    height: 100%;
    min-height: 0;
    margin: 0;
  }

  .server-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
  }

  .server-actions {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .view-map {
    padding: 10px 12px;
    background: rgba(76, 169, 255, 0.15);
    color: var(--text);
    font-weight: 600;
    border-radius: 10px;
    border: 1px solid var(--border);
    cursor: pointer;
  }

  .join-button {
    padding: 10px 14px;
    background: var(--accent-blue);
    color: #0b0f1e;
    font-weight: 600;
    border-radius: 10px;
    border: none;
    text-decoration: none;
    box-shadow: var(--shadow);
  }

  .player-list {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .player-list--scroll {
    max-height: min(320px, 40vh);
    overflow-y: auto;
    padding-right: 4px;
  }

  .player-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 8px;
    border: 1px solid var(--border);
    border-radius: 10px;
    background: rgba(0, 0, 0, 0.2);
  }

  .player-row--selected {
    outline: 2px solid #3b82f6;
    outline-offset: -2px;
    background: radial-gradient(circle at 0 0, rgba(59,130,246,0.25), transparent 50%), var(--panel);
  }

  .player-main {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 180px;
  }

  .avatar {
    width: 36px;
    height: 36px;
    border-radius: 10px;
    border: 1px solid var(--border);
    object-fit: cover;
    background: #0b0f1e;
  }

  .username-link {
    color: var(--text);
    font-weight: 600;
    text-decoration: none;
    display: inline-flex;
    align-items: center;
    gap: 0.25rem;
  }

  .username-link:hover {
    text-decoration: underline;
  }

  .username-link--selected {
    color: #60a5fa;
    text-shadow: 0 0 8px rgba(59, 130, 246, 0.45);
  }

  .theme-light .username-link--selected {
    color: #2563eb;
    text-shadow: none;
  }

  .role-icon {
    font-size: 0.9em;
  }

  .player-tags {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    justify-content: flex-end;
  }

  .pill {
    padding: 4px 8px;
    background: rgba(255, 255, 255, 0.06);
    border: 1px solid var(--border);
    border-radius: 999px;
    font-size: 11px;
    color: var(--text);
  }

  .small {
    font-size: 12px;
  }

  .profile-card {
    display: flex;
    align-items: center;
    gap: 16px;
  }

  .profile-avatar {
    width: 90px;
    height: 90px;
    border-radius: 20px;
    overflow: hidden;
    border: 1px solid var(--border);
    background: #0b0f1e;
    display: grid;
    place-items: center;
  }

  .profile-avatar img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  .profile-meta h2 {
    margin: 0;
  }

  .permissions-grid {
    display: flex;
    flex-direction: column;
    gap: 12px;
  }

  .permission-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 12px;
    border: 1px solid var(--border);
    border-radius: 12px;
    background: rgba(255,255,255,0.03);
  }

  .permission-status {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .avatar-fallback.large {
    width: 100%;
    height: 100%;
    border-radius: 20px;
    font-size: 32px;
  }

  .servers-search {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-bottom: 16px;
  }

  .servers-search input {
    flex: 1;
    padding: 10px 12px;
    border-radius: 10px;
    border: 1px solid var(--border);
    background: rgba(255,255,255,0.05);
    color: var(--text);
  }

  .servers-search button {
    padding: 10px 12px;
    border-radius: 10px;
    border: 1px solid var(--border);
    background: rgba(255,255,255,0.08);
    color: var(--text);
    cursor: pointer;
  }

  .admin-user-meta {
    margin-top: 6px;
    display: flex;
    flex-direction: column;
    gap: 2px;
    font-size: 11px;
    color: var(--muted);
  }

  .admin-user-meta-row {
    display: flex;
    gap: 4px;
    flex-wrap: wrap;
  }

  .admin-user-meta-row .muted.small {
    opacity: 0.9;
  }

  .servers-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
    gap: 16px;
  }

  .server-card-grid {
    background: linear-gradient(180deg, var(--panel), var(--panel-strong));
    border: 1px solid var(--border);
    border-radius: 14px;
    padding: 14px;
    box-shadow: var(--shadow);
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .server-card-grid-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding-bottom: 8px;
    border-bottom: 1px solid var(--border);
  }

  .server-card-grid-actions {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
    justify-content: flex-end;
  }

  .role-rows {
    display: grid;
    gap: 8px;
  }

  .role-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 10px 12px;
    border-radius: 8px;
    color: #0b0f1e;
    font-weight: 600;
  }

  .role-row-label {
    font-size: 14px;
  }

  .role-row-count {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 26px;
    padding: 4px 8px;
    border-radius: 999px;
    background: rgba(0,0,0,0.2);
    color: #fff;
    font-size: 12px;
  }

  .alert {
    margin-bottom: 16px;
    padding: 12px 14px;
    border-radius: 12px;
    border: 1px solid #ff6b6b33;
    background: #31101a;
    color: #ffb5b5;
  }

  .resize-handle {
    position: relative;
    width: 14px;
    height: 100%;
    align-self: stretch;
    justify-self: stretch;
    border-radius: 8px;
    background: rgba(255, 255, 255, 0.02);
    border: 1px solid var(--border);
    cursor: col-resize;
    touch-action: none;
    user-select: none;
    transition: background 0.15s ease, border-color 0.15s ease;
  }

  .resize-handle::before {
    content: "";
    position: absolute;
    top: 16px;
    bottom: 16px;
    left: 50%;
    width: 1px;
    transform: translateX(-0.5px);
    background: rgba(255, 255, 255, 0.12);
    border-radius: 999px;
  }

  .resize-handle::after {
    content: "";
    position: absolute;
    top: 50%;
    left: 50%;
    width: 6px;
    height: 40px;
    transform: translate(-50%, -50%);
    background: radial-gradient(circle, rgba(255, 255, 255, 0.18) 2px, transparent 3px);
    background-size: 6px 10px;
    background-repeat: repeat-y;
    opacity: 0.8;
  }

  .resize-handle:hover,
  .resize-handle.dragging {
    background: rgba(96, 165, 250, 0.08);
    border-color: rgba(96, 165, 250, 0.5);
  }

  .resize-handle:active {
    background: rgba(96, 165, 250, 0.12);
  }

  @media (max-width: 720px) {
    .header {
      flex-direction: column;
      align-items: flex-start;
    }

    .panel-header {
      flex-direction: column;
      align-items: flex-start;
    }
  }
`;

type AccessProps = {
  user: AuthUser;
  onUnlinkDiscord: () => Promise<void>;
  onUnlinkRoblox: () => Promise<void>;
};

export const AccessDeniedPage: React.FC<AccessProps> = ({
  user,
  onUnlinkDiscord,
  onUnlinkRoblox,
}) => {
  const [unlinkingDiscord, setUnlinkingDiscord] = useState(false);
  const [unlinkingRoblox, setUnlinkingRoblox] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const discordProfile = user.discord;
  const discordDisplay =
    discordProfile?.serverDisplayName ||
    discordProfile?.globalName ||
    discordProfile?.username ||
    "Discord not linked";
  const discordHandle = discordProfile?.username ? `@${discordProfile.username}` : "Not linked";
  const discordLoginUrl = `${API_BASE_URL}/auth/discord/login`;
  const robloxLoginUrl = `${API_BASE_URL}/auth/roblox/login`;
  const canLinkDiscord = user.permissions.hasRoblox && !user.permissions.hasDiscord;
  const shouldShowPurchaseMessage =
    !user.permissions.canModerate &&
    !user.permissions.isAdmin &&
    !user.permissions.isSupervisor &&
    !user.permissions.hasDashboardRole;

  const handleUnlinkDiscord = async () => {
    setError(null);
    setUnlinkingDiscord(true);
    try {
      await onUnlinkDiscord();
    } catch {
      setError("Failed to unlink Discord, please try again.");
    } finally {
      setUnlinkingDiscord(false);
    }
  };

  const handleUnlinkRoblox = async () => {
    setError(null);
    setUnlinkingRoblox(true);
    try {
      await onUnlinkRoblox();
    } catch {
      setError("Failed to unlink Roblox, please try again.");
    } finally {
      setUnlinkingRoblox(false);
    }
  };

  return (
    <div className="dashboard">
      <style>{globalStyles}</style>
      <header className="header">
        <div>
          <p className="eyebrow">Network Dashboard</p>
          <h1>Access denied</h1>
          <p className="muted small">
            You need a Supervisor/Admin Discord role or the Dashboard Access role (1443481782380138516) and must link
            both Roblox and Discord.
          </p>
          {shouldShowPurchaseMessage && (
            <div className="alert" style={{ marginTop: 8 }}>
              <p style={{ margin: 0 }}>
                To purchase dashboard access, join our Discord at{" "}
                <a href="https://discord.gg/netransit" target="_blank" rel="noreferrer" style={{ color: "#9cb3d8" }}>
                  discord.gg/netransit
                </a>{" "}
                and buy the Live GPS Dashboard Access product in the{" "}
                <a
                  href="https://discord.com/channels/882441222487162912/shop/1443481780706480209"
                  target="_blank"
                  rel="noreferrer"
                  style={{ color: "#9cb3d8" }}
                >
                  shop
                </a>
                .
              </p>
            </div>
          )}
        </div>
      </header>
      <section className="panel">
        <div className="panel-header">
          <h2>Your links</h2>
          <p className="muted">Make sure both accounts are connected.</p>
        </div>
        <div className="permissions-grid">
          <div className="permission-row">
            <div>
              <p className="muted small">Roblox</p>
              <div className="pill">{user.permissions.hasRoblox ? user.username : "Not linked"}</div>
            </div>
            <div className="permission-status" style={{ gap: 8 }}>
              {user.permissions.hasRoblox ? (
                <>
                  <button className="view-map" onClick={() => (window.location.href = robloxLoginUrl)}>
                    Change
                  </button>
                  <button
                    className="view-map"
                    onClick={handleUnlinkRoblox}
                    disabled={unlinkingRoblox}
                    style={{ background: "transparent" }}
                  >
                    Unlink
                  </button>
                </>
              ) : (
                <button className="join-button" onClick={() => (window.location.href = robloxLoginUrl)}>
                  Link Roblox
                </button>
              )}
            </div>
          </div>
          <div className="permission-row">
            <div>
              <p className="muted small">Discord</p>
              <div className="pill">{user.permissions.hasDiscord ? discordDisplay : "Not linked"}</div>
              <p className="muted small" style={{ marginTop: 6 }}>
                {discordHandle}
              </p>
            </div>
            <div className="permission-status" style={{ gap: 8, flexWrap: "wrap" }}>
              {user.permissions.hasDiscord ? (
                <>
                  <button
                    className="view-map"
                    onClick={() => {
                      localStorage.removeItem("user");
                      window.location.href = discordLoginUrl;
                    }}
                  >
                    Change
                  </button>
                  <button
                    className="view-map"
                    type="button"
                    onClick={handleUnlinkDiscord}
                    disabled={unlinkingDiscord}
                    style={{ background: "transparent" }}
                  >
                    Unlink
                  </button>
                </>
              ) : (
                <button
                  className="view-map"
                  type="button"
                  disabled={!canLinkDiscord}
                  onClick={() => {
                    localStorage.removeItem("user");
                    window.location.href = discordLoginUrl;
                  }}
                >
                  Link Discord
                </button>
              )}
            </div>
          </div>
        </div>
        {error && (
          <p className="mod-error" role="alert" style={{ marginTop: 12 }}>
            {error}
          </p>
        )}
      </section>
    </div>
  );
};

export default DashboardPage;
