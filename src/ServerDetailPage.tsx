import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import "./dashboardLayout.css";
import { useNavigate, useParams } from "react-router-dom";
import { globalStyles, shortenServerId, getJoinUrl, type GameState, type Server, type Player } from "./dashboard";
import { useAuth } from "./AuthGate";
import PlayerRow from "./PlayerRow";
import LiveMap from "./LiveMap";
import { useAvatarMap } from "./useAvatarMap";
import AppShell from "./components/AppShell";
import ServerModerationModal from "./components/ServerModerationModal";

const API_BASE = import.meta.env.VITE_API_URL;
const DEFAULT_SPLIT = 0.34;
const SPLIT_KEY = "netdash.split.server";
const clampSplit = (value: number) => Math.min(0.55, Math.max(0.18, value));
const ServerDetailPage: React.FC = () => {
  const { serverId: routeServerId } = useParams<{ serverId: string }>();
  const navigate = useNavigate();
  const { logout, user } = useAuth();
  const [playersState, setPlayersState] = useState<GameState | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedServerId, setSelectedServerId] = useState<string | null>(routeServerId ?? null);
  const [split, setSplit] = useState(() => {
    try {
      const saved = localStorage.getItem(SPLIT_KEY);
      const parsed = saved ? Number(saved) : NaN;
      if (Number.isFinite(parsed)) return clampSplit(parsed);
    } catch {
      // ignore storage errors
    }
    return DEFAULT_SPLIT;
  });
  const [dragging, setDragging] = useState(false);
  const contentGridRef = useRef<HTMLDivElement | null>(null);
  const [highlightedPlayerId, setHighlightedPlayerId] = useState<number | null>(null);
  const [selectionSource, setSelectionSource] = useState<"map" | "list" | null>(null);
  const [isMapFullscreen, setIsMapFullscreen] = useState(false);
  const resizeHandleRef = useRef<HTMLDivElement | null>(null);
  const pointerIdRef = useRef<number | null>(null);
  const resizeRafRef = useRef<number | null>(null);
  const [resizeTick, setResizeTick] = useState(0);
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
  }, [scheduleResize]);

  useEffect(() => {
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

        const [, playersData] = (await Promise.all([summaryRes.json(), playersRes.json()])) as [
          GameState["lastUpdated"],
          GameState
        ];

        if (cancelled) return;
        setPlayersState(playersData);
        setSelectedServerId((prev) => prev ?? routeServerId ?? playersData?.servers?.[0]?.serverId ?? null);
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
  }, [logout, routeServerId]);

  useEffect(() => {
    if (!highlightedPlayerId) return;
    const row = document.querySelector(`[data-userid="${highlightedPlayerId}"]`);
    if (row instanceof HTMLElement) {
      row.scrollIntoView({ block: "nearest" });
    }
  }, [highlightedPlayerId]);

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
      if (import.meta.env.DEV && contentGridRef.current) {
        const rect = contentGridRef.current.getBoundingClientRect();
        console.debug("[map] splitter end", { w: rect.width, h: rect.height });
      }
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

  const currentServer = useMemo<Server | undefined>(() => {
    if (!playersState) return undefined;
    return playersState.servers.find((s) => s.serverId === (selectedServerId ?? routeServerId));
  }, [playersState, selectedServerId, routeServerId]);

  const playersWithServer: Player[] = currentServer?.players || [];

  const { avatarUrl } = useAvatarMap(playersWithServer);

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
      <AppShell
        headerProps={{
          activeTab: "servers",
          showLiveDot: true,
          liveLabel: loading ? "Syncing" : "Live",
          title: "Server not found",
        }}
        styles={globalStyles}
      >
        <div style={{ textAlign: "center" }}>
          <p className="muted">This server is offline or could not be found.</p>
          <button className="view-map" onClick={() => navigate("/servers")}>
            Back to Servers
          </button>
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell
      headerProps={{
        activeTab: "servers",
        showLiveDot: true,
        liveLabel: loading ? "Syncing" : "Live",
        title: "Operations Pulse",
      }}
      styles={globalStyles}
    >

      <div
        className="content-grid"
        ref={contentGridRef}
        style={{
          gridTemplateColumns: `minmax(240px, ${split}fr) 14px minmax(0, ${(1 - split).toFixed(2)}fr)`,
        }}
      >
        <section className="panel panel-servers">
          <div className="panel-header">
            <div>
              <p className="muted small">Server</p>
              <h2>{shortenServerId(currentServer.serverId)}</h2>
              <p className="muted small">
                {playersWithServer.length} players • Last updated {currentServer.updatedAt}
              </p>
            </div>
            <div className="server-actions">
              <button className="view-map" onClick={() => navigate("/servers")}>
                Back
              </button>
              {canModerateServers && (
                <button
                  className="view-map"
                  onClick={() => {
                    setModServerId(currentServer.serverId);
                    setModServerName(shortenServerId(currentServer.serverId));
                  }}
                >
                  Tools
                </button>
              )}
              {getJoinUrl(currentServer) ? (
                <a className="join-button" href={getJoinUrl(currentServer) ?? "#"}>
                  Join
                </a>
              ) : null}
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
            <p className="muted">Player positions (this server).</p>
          </div>
          <LiveMap
            servers={[currentServer]}
            selectedServerId={currentServer.serverId}
            onSelect={() => {}}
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

export default ServerDetailPage;
