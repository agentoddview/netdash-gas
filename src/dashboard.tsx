import React, { useEffect, useState, useCallback, useRef } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import "./dashboardLayout.css";
import { useAuth, type AuthUser } from "./AuthGate";
import LiveMap, { type StopOverlayContext } from "./LiveMap";
import PlayerRowItem from "./PlayerRow";
import MapShell from "./components/MapShell";
import LiveNotificationsPanel from "./components/LiveNotificationsPanel";
import PanelModeRow, { type PanelMode } from "./components/PanelModeRow";
import LivePlayerMenu from "./components/LivePlayerMenu";
import LiveBusMenu from "./components/LiveBusMenu";
import RouteTimelineMenu from "./components/RouteTimelineMenu";
import StopSelectMenu, { type StopSelectBusSelection } from "./components/StopSelectMenu";
import { useCurrentRouteRun } from "./hooks/useCurrentRouteRun";
import { useRouteRun } from "./hooks/useRouteRun";
import { resolveCurrentRunSelection } from "./api/routeRuns";
import { nameColorForPlayer } from "./utils/nameColor";
import { useDashboardPreferences } from "./DashboardPreferencesContext";
import { formatRelativeTime } from "./utils/relativeTime";
import ServerModerationModal from "./components/ServerModerationModal";
import { useGameSlug } from "./GameContext";
import type { DashboardRouteState, DashboardSelection } from "./dashboardNavigation";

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
  bus?: string | null;
  routeCode?: string | null;
  currentStopCode?: string | null;
  nextStop?: string | null;
  orderedRouteStops?: string[] | null;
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
const selectedServerStorageKey = (gameSlug: string) =>
  `netdash-selected-server:${gameSlug}`;
const headshotApiUrl = (userId: number) => `${API_BASE}/proxy/avatar/${userId}`;
const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || "https://api.netransit.net";

export const shortenServerId = (id: string) => {
  if (!id) return "-";
  const [, jobId] = id.split(":");
  const value = jobId || id;
  return value.length > 8 ? `${value.slice(0, 8)}...` : value;
};

const trimToNull = (value: string | null | undefined): string | null => {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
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
  const navigate = useNavigate();
  const location = useLocation();
  const { user, logout, unlinkDiscord, unlinkRoblox } = useAuth();
  const { compactLists } = useDashboardPreferences();
  const gameSlug = useGameSlug();
  const routeState = (location.state as DashboardRouteState | null) ?? null;
  const storedSelectedServerId =
    typeof window !== "undefined"
      ? window.localStorage.getItem(selectedServerStorageKey(gameSlug))
      : null;
  const initialSelection = routeState?.dashboardSelection ?? null;
  const initialServerId =
    routeState?.dashboardServerId ??
    initialSelection?.serverId ??
    storedSelectedServerId ??
    null;
  const initialPanelMode: PanelMode =
    routeState?.dashboardPanelMode ??
    (initialSelection?.kind === "stop"
      ? "stops"
      : initialSelection?.kind === "player"
        ? "player"
        : "servers");
  const [summary, setSummary] = useState<SummaryResponse | null>(null);
  const [playersState, setPlayersState] = useState<PlayersResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [avatarMap, setAvatarMap] = useState<Record<number, string>>({});
  const [selectedServerId, setSelectedServerId] = useState<string | null>(initialServerId);
  const [panelMode, setPanelMode] = useState<PanelMode>(initialPanelMode);
  const [selected, setSelected] = useState<DashboardSelection | null>(initialSelection);
  const [activeRouteRunId, setActiveRouteRunId] = useState<string | null>(null);
  const [selectedRouteRunId, setSelectedRouteRunId] = useState<string | null>(null);
  const [centerOnPlayerNonce, setCenterOnPlayerNonce] = useState(0);
  const [centerOnStopNonce, setCenterOnStopNonce] = useState(0);
  const [selectionSource, setSelectionSource] = useState<"map" | "list" | "stop" | null>(null);
  const [modServerId, setModServerId] = useState<string | null>(null);
  const [modServerName, setModServerName] = useState<string>("");
  const [isMapFullscreen, setIsMapFullscreen] = useState(false);
  const consumedDashboardStateKeyRef = useRef<string | null>(null);
  const serverCardRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const selectedPlayerId = selected?.kind === "player" ? selected.userId : null;
  const selectedStopName = selected?.kind === "stop" ? selected.stopName : null;
  const selectPlayer = useCallback(
    (source: "map" | "list", userId: number | null, serverId: string | null) => {
      setSelectionSource(source);
      if (userId === null) {
        setSelected(null);
        return;
      }
      setSelected({ kind: "player", userId, serverId });
    },
    []
  );
  const selectStop = useCallback(
    (
      stopName: string | null,
      options?: { centerMap?: boolean; serverId?: string | null }
    ) => {
      setSelectionSource("stop");
      const trimmed = typeof stopName === "string" ? stopName.trim() : "";
      if (trimmed.length === 0) {
        setSelected(null);
        return;
      }
      const nextServerId = options?.serverId?.trim() || selectedServerId || null;
      if (nextServerId && nextServerId !== selectedServerId) {
        setSelectedServerId(nextServerId);
      }
      setSelected({ kind: "stop", stopName: trimmed, serverId: nextServerId });
      if (options?.centerMap) {
        setCenterOnStopNonce((current) => current + 1);
      }
    },
    [selectedServerId]
  );
  const handleSelectPlayerFromMap = useCallback(
    (valueOrUpdater: number | null | ((prev: number | null) => number | null)) => {
      const nextUserId =
        typeof valueOrUpdater === "function" ? valueOrUpdater(selectedPlayerId) : valueOrUpdater;
      selectPlayer("map", nextUserId, selectedServerId);
      if (nextUserId !== null) {
        setPanelMode("player");
      }
    },
    [selectPlayer, selectedPlayerId, selectedServerId]
  );
  const handleSelectStopFromMap = useCallback(
    (stopName: string | null) => {
      selectStop(stopName);
      if (typeof stopName === "string" && stopName.trim().length > 0) {
        setPanelMode("stops");
      }
    },
    [selectStop]
  );

  useEffect(() => {
    if (consumedDashboardStateKeyRef.current === location.key) return;
    consumedDashboardStateKeyRef.current = location.key;
    if (!routeState) return;

    const nextSelection = routeState.dashboardSelection ?? null;
    const nextServerId = routeState.dashboardServerId ?? nextSelection?.serverId ?? null;

    if (nextServerId) {
      setSelectedServerId(nextServerId);
    }

    setSelected(nextSelection);
    setPanelMode(
      routeState.dashboardPanelMode ??
        (nextSelection?.kind === "stop"
          ? "stops"
          : nextSelection?.kind === "player"
            ? "player"
            : "servers")
    );
    setSelectionSource(
      nextSelection?.kind === "stop"
        ? "stop"
        : nextSelection?.kind === "player"
          ? "list"
          : null
    );

    if (nextSelection?.kind === "player" && routeState.dashboardCenterOnPlayer) {
      setCenterOnPlayerNonce((current) => current + 1);
    }

    if (nextSelection?.kind === "stop" && routeState.dashboardCenterOnStop) {
      setCenterOnStopNonce((current) => current + 1);
    }
  }, [location.key, routeState]);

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
          fetch(`${API_BASE}/dashboard/summary?game=${encodeURIComponent(gameSlug)}`, {
            signal: controller.signal,
            cache: "no-store",
            credentials: "include",
          }),
          fetch(`${API_BASE}/dashboard/players?game=${encodeURIComponent(gameSlug)}`, {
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
        setSelectedServerId((prev) => {
          if (prev && playersData?.servers?.some((server) => server.serverId === prev)) {
            return prev;
          }
          return playersData?.servers?.[0]?.serverId ?? null;
        });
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
  }, [gameSlug, logout, user?.permissions?.canSeeDashboard]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const key = selectedServerStorageKey(gameSlug);
    if (selectedServerId) {
      window.localStorage.setItem(key, selectedServerId);
    }
  }, [gameSlug, selectedServerId]);

  useEffect(() => {
    if (typeof window === "undefined") return undefined;
    const key = selectedServerStorageKey(gameSlug);
    const handleStorage = (event: StorageEvent) => {
      if (event.key !== key || !event.newValue) return;
      setSelectedServerId((current) =>
        current === event.newValue ? current : event.newValue
      );
    };
    window.addEventListener("storage", handleStorage);
    return () => window.removeEventListener("storage", handleStorage);
  }, [gameSlug]);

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
    return formatRelativeTime(date);
  };

  const avatarUrl = (userId: number) => avatarMap[userId] || headshotApiUrl(userId);
  const canModerateServers = !!user?.permissions?.canModerate;
  const handleSelectServer = useCallback((id: string) => setSelectedServerId(id), []);

  useEffect(() => {
    if (selectedPlayerId === null) return;
    const row = document.querySelector(`[data-userid="${selectedPlayerId}"]`);
    if (row instanceof HTMLElement) {
      row.scrollIntoView({ block: "nearest" });
    }
  }, [selectedPlayerId]);

  useEffect(() => {
    if (panelMode !== "servers" || !selectedServerId) return;
    const target = serverCardRefs.current[selectedServerId];
    if (!(target instanceof HTMLElement)) return;
    requestAnimationFrame(() => {
      target.scrollIntoView({ block: "start", behavior: "auto" });
    });
  }, [panelMode, playersState?.servers?.length, selectedServerId]);

  const servers = playersState?.servers || [];
  const currentServerId = selectedServerId ?? servers[0]?.serverId ?? "";
  const currentServer =
    servers.find((server) => server.serverId === currentServerId) ?? null;
  const currentServerPlayers =
    currentServer?.players ?? [];
  const selectedPlayerContext = (() => {
    if (selected?.kind !== "player") return null;
    const selectedPlayerServerId = selected.serverId;
    if (selectedPlayerServerId) {
      const preferredServer = servers.find((server) => server.serverId === selectedPlayerServerId);
      const preferredPlayer = preferredServer?.players?.find((player) => player.userId === selected.userId) ?? null;
      if (preferredServer && preferredPlayer) {
        return {
          player: preferredPlayer,
          serverId: preferredServer.serverId,
          serverLabel: shortenServerId(preferredServer.serverId),
        };
      }
    }
    for (const server of servers) {
      const match = (server.players || []).find((player) => player.userId === selected.userId);
      if (match) {
        return {
          player: match,
          serverId: server.serverId,
          serverLabel: shortenServerId(server.serverId),
        };
      }
    }
    return null;
  })();
  const currentRunServerId = selectedPlayerContext?.serverId ?? null;
  const currentRunUserId = selectedPlayerContext?.player?.userId ?? null;
  const currentRunContextKey =
    currentRunServerId && currentRunUserId !== null
      ? `${currentRunServerId}:${currentRunUserId}`
      : null;
  const defaultRunSelectionRef = useRef<string | null>(null);
  const prevCurrentRunIdRef = useRef<string | null | undefined>(undefined);
  const { data: currentRouteRun, isFetched: currentRouteRunFetched } = useCurrentRouteRun(
    currentRunServerId,
    currentRunUserId
  );
  const isCurrentRouteRunActive =
    activeRouteRunId !== null &&
    currentRouteRun !== null &&
    currentRouteRun !== undefined &&
    currentRouteRun.id === activeRouteRunId;
  const shouldFetchActiveRouteRunDetail =
    activeRouteRunId !== null && !isCurrentRouteRunActive;
  const { data: selectedRouteRun } = useRouteRun(activeRouteRunId, {
    enabled: shouldFetchActiveRouteRunDetail,
    refetchIntervalMs: false,
  });
  const activeRouteRunDetail = activeRouteRunId
    ? isCurrentRouteRunActive
      ? currentRouteRun
      : selectedRouteRun
    : null;
  const stopOverlayContext: StopOverlayContext =
    activeRouteRunId !== null && activeRouteRunDetail
      ? {
          mode: "run",
          routeCode: trimToNull(activeRouteRunDetail.route_code) ?? "",
          currentStop: trimToNull(activeRouteRunDetail.currentStop),
          nextStop: trimToNull(activeRouteRunDetail.nextStop),
          runId: activeRouteRunDetail.id,
        }
      : {
          mode: "live",
          routeCode: trimToNull(selectedPlayerContext?.player?.routeCode),
          currentStop: trimToNull(selectedPlayerContext?.player?.currentStopCode),
          nextStop: trimToNull(selectedPlayerContext?.player?.nextStop),
        };
  const currentRunSelection = resolveCurrentRunSelection(currentRouteRun);

  const handleViewSelectedPlayerPage = () => {
    if (!selectedPlayerContext?.player) return;
    navigate(`/players/${selectedPlayerContext.player.userId}`);
  };

  const handleCenterSelectedPlayer = () => {
    if (!selectedPlayerContext?.player) return;
    if (currentServerId !== selectedPlayerContext.serverId) {
      setSelectedServerId(selectedPlayerContext.serverId);
    }
    selectPlayer("list", selectedPlayerContext.player.userId, selectedPlayerContext.serverId);
    setCenterOnPlayerNonce((current) => current + 1);
  };

  const handleClearSelectedPlayer = () => {
    setSelectionSource("list");
    setSelected(null);
  };

  const handleSelectBusFromStopMenu = useCallback(
    (selection: StopSelectBusSelection) => {
      const nextServerId = selection.serverId?.trim() || currentServerId || null;
      if (nextServerId && nextServerId !== currentServerId) {
        setSelectedServerId(nextServerId);
      }
      selectPlayer("list", selection.userId, nextServerId);
      setPanelMode("player");
      setCenterOnPlayerNonce((current) => current + 1);
    },
    [currentServerId, selectPlayer]
  );

  const handleSelectBusPlayer = useCallback(
    (userId: number, serverId: string) => {
      if (serverId !== currentServerId) {
        setSelectedServerId(serverId);
      }
      selectPlayer("list", userId, serverId);
      setPanelMode("player");
      setCenterOnPlayerNonce((current) => current + 1);
    },
    [currentServerId, selectPlayer]
  );

  useEffect(() => {
    setActiveRouteRunId(null);
    setSelectedRouteRunId(null);
    defaultRunSelectionRef.current = null;
    prevCurrentRunIdRef.current = undefined;
  }, [currentRunContextKey]);

  useEffect(() => {
    if (!currentRunContextKey) return;
    if (!currentRouteRunFetched) return;
    if (defaultRunSelectionRef.current === currentRunContextKey) return;
    setActiveRouteRunId(currentRunSelection.activeRouteRunId);
    setSelectedRouteRunId(currentRunSelection.selectedRouteRunId);
    defaultRunSelectionRef.current = currentRunContextKey;
  }, [currentRouteRunFetched, currentRunContextKey, currentRunSelection]);

  useEffect(() => {
    if (!currentRunContextKey) return;
    if (!currentRouteRunFetched) return;
    const newRunId = currentRunSelection.activeRouteRunId;
    const prevRunId = prevCurrentRunIdRef.current;
    prevCurrentRunIdRef.current = newRunId;
    if (prevRunId === undefined || prevRunId === newRunId) return;
    setActiveRouteRunId(newRunId);
    setSelectedRouteRunId(currentRunSelection.selectedRouteRunId);
  }, [currentRunContextKey, currentRouteRunFetched, currentRunSelection]);

  const handleSelectRouteRun = useCallback((runId: string) => {
    setActiveRouteRunId(runId);
    setSelectedRouteRunId(runId);
  }, []);

  const handleBackToCurrentRun = useCallback(() => {
    setActiveRouteRunId(currentRunSelection.activeRouteRunId);
    setSelectedRouteRunId(currentRunSelection.selectedRouteRunId);
  }, [currentRunSelection]);

  const showBackToCurrentRun =
    selectedRouteRunId !== null &&
    (selectedRouteRunId !== currentRunSelection.selectedRouteRunId ||
      activeRouteRunId !== currentRunSelection.activeRouteRunId);

  return (
    <MapShell
      activeTab="main"
      liveLabel={loading ? "Syncing" : "Live"}
      styles={globalStyles}
      drawerTitle={
        panelMode === "servers"
          ? "Servers & Players"
          : panelMode === "player"
            ? "Live Player Menu"
            : panelMode === "buses"
              ? "Live Bus Menu"
              : panelMode === "route"
                ? "Route Map"
                : "Stop Select"
      }
      panelModeRow={<PanelModeRow mode={panelMode} setMode={setPanelMode} />}
      drawerOpen
      floatingBottomRight={
        currentServerId ? (
          <LiveNotificationsPanel
            serverId={currentServerId}
            serverLabel={shortenServerId(currentServerId)}
            onSelectPlayer={(userId, serverId) => {
              const nextServerId = serverId?.trim() || currentServerId || null;
              if (nextServerId && nextServerId !== currentServerId) {
                setSelectedServerId(nextServerId);
              }
              selectPlayer("list", userId, nextServerId);
              setPanelMode("player");
            }}
            onSelectStop={(stopName, serverId) => {
              selectStop(stopName, {
                centerMap: true,
                serverId: serverId?.trim() || currentServerId || null,
              });
              setPanelMode("stops");
            }}
            onOpenCash={(userId) =>
              navigate(`/players/${userId}#cash-log`, {
                state: { scrollTarget: "cash-log" },
              })
            }
          />
        ) : null
      }
      serverSelect={
        <select
          id="map-shell-main-server"
          value={currentServerId}
          onChange={(event) => handleSelectServer(event.target.value)}
        >
          {servers.map((server) => (
            <option key={server.serverId} value={server.serverId}>
              {shortenServerId(server.serverId)}
            </option>
          ))}
        </select>
      }
      topRightStats={{
        playersOnline: summary?.onlineTotal ?? 0,
        serversOnline: summary?.serversOnline ?? 0,
        lastUpdated: error ? "Error" : formatDate(summary?.lastUpdated),
      }}
      drawerContent={
        <div key={panelMode} className={`left-panel-view left-panel-view--${panelMode}`}>
          {panelMode === "servers" ? (
            <div className="server-grid">
              {loading ? <p className="muted">Loading servers...</p> : null}
              {!loading && servers.length === 0 ? <p className="muted">No servers online right now.</p> : null}
              {!loading &&
                servers.map((server) => {
                  const joinUrl = getJoinUrl(server);
                  const isSelected = currentServerId === server.serverId;
                  return (
                    <div
                      className={`server-card ${isSelected ? "server-card-selected" : ""}`}
                      key={server.serverId}
                      ref={(node) => {
                        serverCardRefs.current[server.serverId] = node;
                      }}
                    >
                      <div className="server-header">
                        <div>
                          <p className="muted">Server</p>
                          <h3>{shortenServerId(server.serverId)}</h3>
                          <p className="muted small">Updated {formatDate(server.updatedAt)}</p>
                        </div>
                        <div className="server-actions">
                          <button className="view-map" onClick={() => handleSelectServer(server.serverId)}>
                            View
                          </button>
                          {canModerateServers ? (
                            <button
                              className="view-map"
                              onClick={() => {
                                setModServerId(server.serverId);
                                setModServerName(shortenServerId(server.serverId));
                              }}
                            >
                              Tools
                            </button>
                          ) : null}
                          {joinUrl ? (
                            <a className="join-button" href={joinUrl}>
                              Join
                            </a>
                          ) : (
                            <span className="muted small">Join unavailable</span>
                          )}
                        </div>
                      </div>
                      <div className="player-list">
                        {server.players && server.players.length > 0 ? (
                          server.players.map((player) => (
                            <PlayerRowItem
                              key={`${server.serverId}-${player.userId}`}
                              player={player}
                              avatarUrl={avatarUrl}
                              serverId={server.serverId}
                              selected={selectedPlayerId === player.userId}
                              compact={compactLists}
                              hideCurrentStop
                              onUsernameClick={() => {
                                handleSelectServer(server.serverId);
                                selectPlayer("list", player.userId, server.serverId);
                                setPanelMode("player");
                              }}
                              onSelect={() => {
                                handleSelectServer(server.serverId);
                                selectPlayer("list", player.userId, server.serverId);
                              }}
                            />
                          ))
                        ) : (
                          <p className="muted">No players in this server.</p>
                        )}
                      </div>
                    </div>
                  );
                })}
            </div>
          ) : panelMode === "player" ? (
            <LivePlayerMenu
              player={selectedPlayerContext?.player ?? null}
              serverId={selectedPlayerContext?.serverId ?? null}
              serverLabel={selectedPlayerContext?.serverLabel ?? null}
              selectedRouteRunId={selectedRouteRunId}
              showBackToCurrentRun={showBackToCurrentRun}
              onViewPage={handleViewSelectedPlayerPage}
              onCenterOnMap={handleCenterSelectedPlayer}
              onSelectRouteRun={handleSelectRouteRun}
              onBackToCurrentRun={handleBackToCurrentRun}
              onViewRoute={() => setPanelMode("route")}
              onClose={handleClearSelectedPlayer}
            />
          ) : panelMode === "route" ? (
            <RouteTimelineMenu
              player={selectedPlayerContext?.player ?? null}
              onSelectStop={(stopName) => {
                selectStop(stopName, {
                  centerMap: true,
                  serverId: selectedPlayerContext?.serverId ?? currentServerId ?? null,
                });
                setPanelMode("stops");
              }}
            />
          ) : panelMode === "buses" ? (
            <LiveBusMenu
              servers={servers}
              onSelectPlayer={handleSelectBusPlayer}
            />
          ) : (
            <StopSelectMenu
              serverId={currentServerId || null}
              selectedStopName={selectedStopName}
              selectedKind={selected?.kind ?? null}
              players={currentServerPlayers}
              onSelectStop={selectStop}
              onSelectBus={handleSelectBusFromStopMenu}
            />
          )}
        </div>
      }
    >
      <LiveMap
        servers={servers}
        selectedServerId={currentServerId || null}
        onSelect={handleSelectServer}
        highlightedPlayerId={selectedPlayerId}
        selectedStopName={selectedStopName}
        activeRouteRunId={activeRouteRunId}
        stopOverlayContext={stopOverlayContext}
        onSelectPlayer={handleSelectPlayerFromMap}
        onSelectStop={handleSelectStopFromMap}
        followSelected={selectionSource === "list"}
        centerOnPlayerRequest={
          selectedPlayerContext?.player
            ? { userId: selectedPlayerContext.player.userId, nonce: centerOnPlayerNonce }
            : null
        }
        centerOnStopRequest={
          selectedStopName
            ? { stopName: selectedStopName, nonce: centerOnStopNonce }
            : null
        }
        isFullscreen={isMapFullscreen}
        onToggleFullscreen={() => setIsMapFullscreen((v) => !v)}
        onExitFullscreen={() => setIsMapFullscreen(false)}
        formatServerId={shortenServerId}
        hideToolbar
        controlsTopOffset={80}
      />
      <ServerModerationModal
        isOpen={modServerId !== null}
        onClose={() => setModServerId(null)}
        serverId={modServerId ?? ""}
        serverName={modServerName}
      />
    </MapShell>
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

  .game-selector-wrapper {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 8px 12px;
    background: var(--panel);
    border: 1px solid var(--border);
    border-radius: 999px;
    box-shadow: var(--shadow);
  }

  .game-selector-label {
    font-size: 10px;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.08em;
    color: var(--muted);
    white-space: nowrap;
  }

  .game-selector {
    background: transparent;
    border: none;
    color: var(--text);
    font-size: 13px;
    font-weight: 500;
    cursor: pointer;
    outline: none;
    padding: 0;
  }

  .game-selector option {
    background: var(--panel);
    color: var(--text);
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

  .panel-servers {
    display: flex;
    flex-direction: column;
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
    border-color: #60a5fa;
    box-shadow:
      0 0 0 2px rgba(96, 165, 250, 0.4),
      0 18px 34px rgba(37, 99, 235, 0.14),
      var(--shadow);
    background:
      radial-gradient(circle at top left, rgba(59, 130, 246, 0.14), transparent 52%),
      rgba(255, 255, 255, 0.04);
  }

  .live-map-root {
    position: relative;
    width: 100%;
    height: 100%;
    overflow: hidden;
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
    display: grid;
    grid-template-columns: minmax(220px, 0.95fr) minmax(0, 1.35fr);
    align-items: start;
    gap: 12px;
    padding: 12px;
    border: 1px solid var(--border);
    border-radius: 10px;
    background: rgba(0, 0, 0, 0.2);
    position: relative;
    isolation: isolate;
    user-select: none;
    -webkit-user-select: none;
    -webkit-tap-highlight-color: transparent;
  }

  .player-row--compact {
    width: 100%;
    padding: 10px 12px;
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
    gap: 12px;
    text-align: left;
    background: rgba(18, 24, 38, 0.88);
  }

  .player-row-compact__identity {
    min-width: 0;
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    align-items: center;
    gap: 10px;
  }

  .player-row-compact__copy {
    min-width: 0;
    display: grid;
    gap: 6px;
    position: relative;
    z-index: 1;
  }

  .player-row-compact__name-row {
    min-width: 0;
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .player-row-compact__display {
    margin: 0;
    color: var(--muted);
    font-size: 12px;
    line-height: 1.2;
  }

  .player-row-compact__route-pill,
  .player-row-compact__meta-pill {
    display: inline-flex;
    align-items: center;
    max-width: 100%;
    padding: 4px 8px;
    border-radius: 999px;
    border: 1px solid rgba(148, 163, 184, 0.18);
    background: rgba(255, 255, 255, 0.04);
    font-size: 11px;
    font-weight: 600;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .player-row-compact__route-pill {
    color: #93c5fd;
  }

  .player-row-compact__primary-meta {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
  }

  .player-row-compact__meta-pill--cash {
    color: #fcd34d;
  }

  .player-row-compact__secondary-meta {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
    color: var(--muted);
    font-size: 11px;
    line-height: 1.2;
  }

  .player-row-compact__ring {
    flex: 0 0 auto;
    display: inline-flex;
    align-items: center;
    justify-content: center;
  }

  .player-row--selected {
    outline: 2px solid #3b82f6;
    outline-offset: -2px;
    background: radial-gradient(circle at 0 0, rgba(59,130,246,0.25), transparent 50%), var(--panel);
  }

  .player-main {
    display: flex;
    align-items: center;
    gap: 10px;
    min-width: 0;
    position: relative;
    z-index: 1;
  }

  .player-main__copy {
    min-width: 0;
    display: grid;
    gap: 2px;
  }

  .player-row__summary {
    min-width: 0;
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 12px;
  }

  .player-stats-grid {
    min-width: 0;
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
    padding: 0;
    border: none;
    background: transparent;
    appearance: none;
    -webkit-appearance: none;
    font: inherit;
    line-height: inherit;
    cursor: pointer;
    position: relative;
    z-index: 1;
    mix-blend-mode: normal;
    -webkit-text-fill-color: currentColor;
    text-shadow: none;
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

  .player-row .muted,
  .player-row-compact__display,
  .player-row-compact__secondary-meta,
  .player-row-compact__route-pill,
  .player-row-compact__meta-pill {
    position: relative;
    z-index: 1;
    mix-blend-mode: normal;
    -webkit-text-fill-color: currentColor;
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

  .mobile-menu-toggle {
    display: none;
    width: 44px;
    height: 44px;
    border-radius: 10px;
    border: 1px solid var(--border);
    background: var(--panel);
    color: var(--text);
    cursor: pointer;
    place-items: center;
  }

  .mobile-menu-overlay {
    display: none;
    position: fixed;
    top: 0;
    left: 0;
    right: 0;
    bottom: 0;
    z-index: 100;
    background: var(--bg);
    padding: 16px;
    flex-direction: column;
    gap: 8px;
    overflow-y: auto;
  }

  .mobile-menu-overlay.open {
    display: flex;
  }

  .mobile-menu-overlay .nav-link {
    width: 100%;
    text-align: left;
    padding: 14px 16px;
    font-size: 16px;
  }

  .mobile-menu-overlay .account-item {
    padding: 14px 16px;
    font-size: 16px;
  }

  @media (max-width: 768px) {
    .mobile-menu-toggle {
      display: grid;
    }

    .header .top-nav,
    .header .header-right {
      display: none;
    }

    .header {
      flex-direction: row;
      align-items: center;
      justify-content: space-between;
    }

    .header h1 {
      font-size: 24px;
    }

    .header-right {
      width: 100%;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 8px;
    }

    .top-nav {
      width: 100%;
      gap: 6px;
      flex-wrap: wrap;
    }

    .nav-link {
      padding: 8px 10px;
      font-size: 13px;
    }

    .panel-header {
      flex-direction: column;
      align-items: flex-start;
      gap: 8px;
    }

    .stats {
      grid-template-columns: 1fr 1fr;
      gap: 10px;
    }

    .stat-card {
      padding: 12px;
    }

    .stat-value {
      font-size: 20px;
    }

    .servers-grid {
      grid-template-columns: 1fr;
      gap: 12px;
    }

    .server-card-grid-header {
      flex-direction: column;
      align-items: flex-start;
      gap: 8px;
    }

    .server-card-grid-actions {
      width: 100%;
      justify-content: flex-start;
    }

    .servers-search {
      flex-direction: column;
      gap: 8px;
    }

    .servers-search input {
      width: 100%;
    }

    .servers-search button {
      width: 100%;
      min-height: 44px;
    }

    .player-row {
      grid-template-columns: 1fr;
      gap: 10px;
    }

    .player-main {
      min-width: 0;
      width: 100%;
    }

    .player-row__summary {
      width: 100%;
    }

    .player-tags {
      width: 100%;
      justify-content: flex-start;
    }

    .join-button {
      min-height: 44px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
    }

    .view-map {
      min-height: 44px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
    }

    .account-dropdown {
      position: fixed;
      left: 10px;
      right: 10px;
      bottom: 10px;
      top: auto;
      width: auto;
      min-width: auto;
      z-index: 100;
      border-radius: 14px;
      max-height: 60vh;
      overflow-y: auto;
    }

    .account-item {
      padding: 14px 16px;
      min-height: 44px;
    }

    .panel {
      padding: 14px;
    }

    .profile-card {
      flex-direction: column;
      align-items: flex-start;
      gap: 12px;
    }

    .profile-avatar {
      width: 64px;
      height: 64px;
    }

    .permission-row {
      flex-direction: column;
      align-items: flex-start;
      gap: 8px;
    }

    .permission-status {
      width: 100%;
    }

    .role-grid {
      grid-template-columns: 1fr 1fr;
    }

    .login-btn-row {
      flex-direction: column;
    }

    .login-btn-base {
      width: 100%;
      min-height: 48px;
    }

    .map-fullscreen-inner {
      width: 100vw;
      height: 100vh;
      border-radius: 0;
      border: none;
    }
  }

  @media (max-width: 480px) {
    .header h1 {
      font-size: 20px;
    }

    .stats {
      grid-template-columns: 1fr;
    }

    .pill {
      font-size: 10px;
      padding: 3px 6px;
    }

    .role-grid {
      grid-template-columns: 1fr;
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
