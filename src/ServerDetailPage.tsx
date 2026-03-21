import React, { useCallback, useEffect, useMemo, useState } from "react";
import "./dashboardLayout.css";
import { useNavigate, useParams } from "react-router-dom";
import { globalStyles, shortenServerId, getJoinUrl, type GameState, type Server, type Player } from "./dashboard";
import { useAuth } from "./AuthGate";
import PlayerRow from "./PlayerRow";
import LiveMap from "./LiveMap";
import { useAvatarMap } from "./useAvatarMap";
import MapShell from "./components/MapShell";
import ServerModerationModal from "./components/ServerModerationModal";
import { useGameSlug } from "./GameContext";

const API_BASE = import.meta.env.VITE_API_URL;

type SummaryResponse = {
  onlineTotal: number;
  serversOnline: number;
  lastUpdated: string | null;
};

const ServerDetailPage: React.FC = () => {
  const { serverId: routeServerId } = useParams<{ serverId: string }>();
  const navigate = useNavigate();
  const { logout, user } = useAuth();
  const gameSlug = useGameSlug();
  const [playersState, setPlayersState] = useState<GameState | null>(null);
  const [summary, setSummary] = useState<SummaryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedServerId, setSelectedServerId] = useState<string | null>(routeServerId ?? null);
  const [highlightedPlayerId, setHighlightedPlayerId] = useState<number | null>(null);
  const [selectionSource, setSelectionSource] = useState<"map" | "list" | null>(null);
  const [isMapFullscreen, setIsMapFullscreen] = useState(false);
  const canModerateServers = !!user?.permissions?.canModerate;
  const [modServerId, setModServerId] = useState<string | null>(null);
  const [modServerName, setModServerName] = useState<string>("");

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

  useEffect(() => {
    if (routeServerId) {
      setSelectedServerId(routeServerId);
    }
  }, [routeServerId]);

  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();

    const load = async () => {
      setError(null);
      try {
        const gameParam = encodeURIComponent(gameSlug);
        const [summaryRes, playersRes] = await Promise.all([
          fetch(`${API_BASE}/dashboard/summary?game=${gameParam}`, {
            signal: controller.signal,
            cache: "no-store",
            credentials: "include",
          }),
          fetch(`${API_BASE}/dashboard/players?game=${gameParam}`, {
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

        const [summaryData, playersData] = (await Promise.all([summaryRes.json(), playersRes.json()])) as [
          SummaryResponse,
          GameState
        ];

        if (cancelled) return;
        setSummary(summaryData);
        setPlayersState(playersData);
        setSelectedServerId((prev) => routeServerId ?? prev ?? playersData?.servers?.[0]?.serverId ?? null);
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

    void load();
    const interval = setInterval(load, 5000);
    return () => {
      cancelled = true;
      clearInterval(interval);
      controller.abort();
    };
  }, [gameSlug, logout, routeServerId]);

  useEffect(() => {
    if (!highlightedPlayerId) return;
    const row = document.querySelector(`[data-userid="${highlightedPlayerId}"]`);
    if (row instanceof HTMLElement) {
      row.scrollIntoView({ block: "nearest" });
    }
  }, [highlightedPlayerId]);

  const availableServers = playersState?.servers ?? [];

  const currentServer = useMemo<Server | undefined>(() => {
    if (!availableServers.length) return undefined;
    const targetId = selectedServerId ?? routeServerId ?? availableServers[0]?.serverId;
    return availableServers.find((server) => server.serverId === targetId);
  }, [availableServers, routeServerId, selectedServerId]);

  const playersWithServer: Player[] = currentServer?.players || [];
  const { avatarUrl } = useAvatarMap(playersWithServer);
  const formatDate = (iso?: string | null) => {
    if (!iso) return "—";
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return "—";
    return new Intl.DateTimeFormat(undefined, {
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
      second: "2-digit",
      hour12: true,
    }).format(date);
  };

  if (loading) {
    return (
      <div className="dashboard">
        <style>{globalStyles}</style>
        <p className="muted" style={{ textAlign: "center" }}>
          Loading server...
        </p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="dashboard">
        <style>{globalStyles}</style>
        <p className="muted" style={{ textAlign: "center" }}>
          Error: {error}
        </p>
      </div>
    );
  }

  if (!currentServer) {
    return (
      <div className="dashboard">
        <style>{globalStyles}</style>
        <div style={{ textAlign: "center" }}>
          <p className="muted">This server is offline or could not be found.</p>
          <button className="view-map" onClick={() => navigate("/servers")}>
            Back to Servers
          </button>
        </div>
      </div>
    );
  }

  return (
    <MapShell
      activeTab="servers"
      liveLabel={loading ? "Syncing" : "Live"}
      styles={globalStyles}
      drawerTitle={`Server ${shortenServerId(currentServer.serverId)}`}
      drawerOpen
      serverSelect={
        <select
          id="map-shell-server-detail"
          value={currentServer.serverId}
          onChange={(event) => {
            const nextServerId = event.target.value;
            setSelectedServerId(nextServerId);
            setHighlightedPlayerId(null);
            navigate(`/servers/${nextServerId}`);
          }}
        >
          {availableServers.map((server) => (
            <option key={server.serverId} value={server.serverId}>
              {shortenServerId(server.serverId)}
            </option>
          ))}
        </select>
      }
      topRightStats={{
        playersOnline: summary?.onlineTotal ?? playersState?.servers.reduce((acc, server) => acc + server.players.length, 0) ?? 0,
        serversOnline: summary?.serversOnline ?? availableServers.length,
        lastUpdated: formatDate(summary?.lastUpdated ?? playersState?.lastUpdated ?? null),
      }}
      drawerContent={
        <>
          <div className="server-card server-card-selected">
            <div className="server-header">
              <div>
                <p className="muted small">Server</p>
                <h3>{shortenServerId(currentServer.serverId)}</h3>
              </div>
              <div className="server-actions">
                <button className="view-map" onClick={() => navigate("/servers")}>
                  Back
                </button>
                {canModerateServers ? (
                  <button
                    className="view-map"
                    onClick={() => {
                      setModServerId(currentServer.serverId);
                      setModServerName(shortenServerId(currentServer.serverId));
                    }}
                  >
                    Tools
                  </button>
                ) : null}
                {getJoinUrl(currentServer) ? (
                  <a className="join-button" href={getJoinUrl(currentServer) ?? "#"}>
                    Join
                  </a>
                ) : null}
              </div>
            </div>
          </div>
          <div className="player-list player-list--scroll">
            {playersWithServer.length > 0 ? (
              playersWithServer.map((player) => (
                <PlayerRow
                  key={`${currentServer.serverId}-${player.userId}`}
                  player={player}
                  avatarUrl={avatarUrl}
                  serverId={currentServer.serverId}
                  selected={highlightedPlayerId === player.userId}
                  onSelect={() => handleSelectPlayerFromRow(player.userId)}
                />
              ))
            ) : (
              <p className="muted">No players in this server.</p>
            )}
          </div>
        </>
      }
    >
      <LiveMap
        servers={[currentServer]}
        selectedServerId={currentServer.serverId}
        onSelect={(serverId) => setSelectedServerId(serverId)}
        highlightedPlayerId={highlightedPlayerId}
        onSelectPlayer={handleSelectPlayerFromMap}
        followSelected={selectionSource === "list"}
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

export default ServerDetailPage;
