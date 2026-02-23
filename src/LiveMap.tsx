import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Server } from "./dashboard";
import maplibregl from "maplibre-gl";
import LiveMapMaplibre, {
  type DotSize,
  type LiveMapPlayer,
} from "./map/LiveMapMaplibre";
import type { Map as MapLibreMap } from "maplibre-gl";
import { ExternalLink, Maximize2, Minus, Plus, RotateCcw, Settings } from "lucide-react";
import { parseOrderedStops } from "./map/routeStopOrdering";
import RoutePathCapturePanel from "./components/admin/RoutePathCapturePanel";

export type StopOverlayContext =
  | {
      mode: "live";
      routeCode: string | null;
      currentStop: string | null;
      nextStop: string | null;
    }
  | {
      mode: "run";
      routeCode: string;
      currentStop: string | null;
      nextStop: string | null;
      runId: string;
    };

export type LiveMapProps = {
  servers: Server[];
  selectedServerId: string | null;
  highlightedPlayerId: number | null;
  selectedStopName?: string | null;
  activeRouteRunId?: string | null;
  stopOverlayContext?: StopOverlayContext | null;
  onSelect: (id: string) => void;
  onSelectPlayer?: (value: number | null | ((prev: number | null) => number | null)) => void;
  onSelectStop?: (stopName: string | null) => void;
  isFullscreen?: boolean;
  onToggleFullscreen?: () => void;
  onExitFullscreen?: () => void;
  formatServerId?: (id: string) => string;
  followSelected?: boolean;
  centerOnPlayerRequest?: { userId: number; nonce: number } | null;
  centerOnStopRequest?: { stopName: string; nonce: number } | null;
  resizeKey?: number;
  hideToolbar?: boolean;
  controlsTopOffset?: number;
};

const DOT_SIZE_KEY = "net-dashboard.dotSize";
const ZOOM_TO_CURSOR_KEY = "net-dashboard.zoomToCursor";
const SHOW_STOPS_KEY = "net-dashboard.showStops";

const DOT_SIZE_MAP: Record<DotSize, number> = {
  small: 5,
  medium: 6,
  large: 7,
};

const defaultFormatServerId = (id: string) => {
  if (!id) return "-";
  const [, jobId] = id.split(":");
  const value = jobId || id;
  return value.length > 8 ? `${value.slice(0, 8)}...` : value;
};

const LiveMap: React.FC<LiveMapProps> = ({
  servers,
  selectedServerId,
  onSelect,
  highlightedPlayerId,
  selectedStopName = null,
  activeRouteRunId = null,
  stopOverlayContext = null,
  onSelectPlayer,
  onSelectStop,
  isFullscreen = false,
  onToggleFullscreen,
  onExitFullscreen,
  formatServerId,
  followSelected = false,
  centerOnPlayerRequest = null,
  centerOnStopRequest = null,
  resizeKey,
  hideToolbar = false,
  controlsTopOffset = 0,
}) => {
  const [dotSize, setDotSize] = useState<DotSize>("medium");
  const [showSettings, setShowSettings] = useState(false);
  const [zoomToCursor, setZoomToCursor] = useState(true);
  const [showStops, setShowStops] = useState(true);
  const mapRef = useRef<MapLibreMap | null>(null);
  const defaultViewRef = useRef<{ center: [number, number]; zoom: number } | null>(null);
  const boundsRef = useRef<maplibregl.LngLatBoundsLike | null>(null);

  useEffect(() => {
    if (!selectedServerId && servers[0]) {
      onSelect(servers[0].serverId);
    }
  }, [servers, selectedServerId, onSelect]);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(DOT_SIZE_KEY);
      if (saved === "small" || saved === "medium" || saved === "large") {
        setDotSize(saved);
      }
      const savedZoomToCursor = localStorage.getItem(ZOOM_TO_CURSOR_KEY);
      if (savedZoomToCursor === "true") setZoomToCursor(true);
      if (savedZoomToCursor === "false") setZoomToCursor(false);
      const savedShowStops = localStorage.getItem(SHOW_STOPS_KEY);
      if (savedShowStops === "true") setShowStops(true);
      if (savedShowStops === "false") setShowStops(false);
    } catch {
      // ignore storage errors
    }
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(DOT_SIZE_KEY, dotSize);
      localStorage.setItem(ZOOM_TO_CURSOR_KEY, String(zoomToCursor));
      localStorage.setItem(SHOW_STOPS_KEY, String(showStops));
    } catch {
      // ignore storage errors
    }
  }, [dotSize, showStops, zoomToCursor]);

  const currentServer = servers.find((s) => s.serverId === selectedServerId) || servers[0];
  const playersWithPos =
    currentServer?.players?.filter(
      (p) => p.position?.mapX !== null && p.position?.mapY !== null
    ) || [];

  const mapPlayers = useMemo<LiveMapPlayer[]>(() => {
    if (!currentServer?.players) return [];
    return currentServer.players.map((player) => {
      const livePlayer = player as typeof player & {
        currentStop?: string | null;
        nextStop?: string | null;
        routeStops?: unknown;
        orderedStops?: unknown;
        routeStopOrder?: unknown;
        routeStopOrdering?: unknown;
      };
      const mapX = player.position?.mapX;
      const mapY = player.position?.mapY;
      const position =
        typeof mapX === "number" && typeof mapY === "number"
          ? {
              mapX,
              mapY,
              x: typeof player.position?.worldX === "number" ? player.position.worldX : undefined,
              y: typeof player.position?.worldZ === "number" ? player.position.worldZ : undefined,
            }
          : undefined;
      const orderedRouteStops =
        parseOrderedStops(player.orderedRouteStops) ??
        parseOrderedStops(livePlayer.orderedStops) ??
        parseOrderedStops(livePlayer.routeStops) ??
        parseOrderedStops(livePlayer.routeStopOrder) ??
        parseOrderedStops(livePlayer.routeStopOrdering);

      return {
        userId: player.userId,
        name: player.username,
        displayName: player.displayName,
        role: player.role,
        team: player.team,
        teamColor: player.teamColor,
        position,
        rank: player.rank,
        miles: player.miles ?? null,
        speed: player.speed ?? null,
        speedMph: player.speedMph ?? null,
        vehicle: player.vehicle ?? null,
        bus: player.bus ?? null,
        cash: player.cash ?? null,
        routeCode: player.routeCode ?? null,
        currentStopCode: player.currentStopCode ?? livePlayer.currentStop ?? null,
        nextStop: player.nextStop ?? livePlayer.nextStop ?? null,
        orderedRouteStops,
        freedriveEnabled: player.freedriveEnabled ?? null,
      };
    });
  }, [currentServer]);

  const dotRadius = DOT_SIZE_MAP[dotSize];
  const formatId = formatServerId ?? defaultFormatServerId;
  const hasServers = servers.length > 0;
  const adminServerOptions = useMemo(
    () => servers.map((server) => ({ serverId: server.serverId, label: formatId(server.serverId) })),
    [servers, formatId]
  );
  const selectedPlayerForAdmin = useMemo(
    () =>
      highlightedPlayerId === null
        ? null
        : currentServer?.players?.find((player) => player.userId === highlightedPlayerId) ?? null,
    [currentServer?.players, highlightedPlayerId]
  );
  const selectedPlayerLabelForAdmin = selectedPlayerForAdmin
    ? (selectedPlayerForAdmin.displayName || selectedPlayerForAdmin.username).trim()
    : null;

  const handleSelectUserId = useCallback(
    (userId: number | null) => {
      if (!onSelectPlayer) return;
      onSelectPlayer(userId);
    },
    [onSelectPlayer]
  );

  const handleSelectStopName = useCallback(
    (stopName: string | null) => {
      if (!onSelectStop) return;
      onSelectStop(stopName);
    },
    [onSelectStop]
  );

  const handleResetView = useCallback(() => {
    const map = mapRef.current;
    if (!map) return;
    const bounds = boundsRef.current;
    if (bounds) {
      map.fitBounds(bounds, { padding: 40, duration: 450 });
    }
  }, []);

  const handleOpenMap = useCallback(() => {
    const targetServerId = currentServer?.serverId ?? selectedServerId ?? servers[0]?.serverId;
    const base = import.meta.env.BASE_URL ?? "/";
    const path = targetServerId
      ? `map?server=${encodeURIComponent(targetServerId)}`
      : "map";
    const url = `${base.replace(/\/?$/, "/")}${path}`;
    window.open(url, "_blank", "noopener,noreferrer");
  }, [currentServer, selectedServerId, servers]);

  useEffect(() => {
    if (resizeKey === undefined) return;
    const map = mapRef.current;
    if (!map) return;
    requestAnimationFrame(() => {
      map.resize();
    });
  }, [resizeKey]);

  const handleZoomIn = useCallback(() => {
    const map = mapRef.current;
    if (!map) return;
    map.easeTo({ zoom: Math.min(map.getMaxZoom(), map.getZoom() + 1), duration: 200 });
  }, []);

  const handleZoomOut = useCallback(() => {
    const map = mapRef.current;
    if (!map) return;
    map.easeTo({ zoom: Math.max(map.getMinZoom(), map.getZoom() - 1), duration: 200 });
  }, []);

  const mapContent = (
    <div className={`map-wrapper ${hideToolbar ? "map-wrapper--bare" : ""}`}>
      {!hideToolbar && (
        <div className="map-toolbar">
          <label className="muted small" htmlFor="server-select">
            Server
          </label>
          <select
            id="server-select"
            value={currentServer?.serverId || ""}
            onChange={(e) => onSelect(e.target.value)}
            className="map-select"
          >
            {servers.map((s) => (
              <option key={s.serverId} value={s.serverId}>
                {formatId(s.serverId)}
              </option>
            ))}
          </select>
        </div>
      )}
      <div className="map-container">
        <LiveMapMaplibre
          className="map-viewport"
          players={mapPlayers}
          serverId={currentServer?.serverId ?? null}
          selectedUserId={highlightedPlayerId}
          selectedStopName={selectedStopName}
          activeRouteRunId={activeRouteRunId}
          stopOverlayContext={stopOverlayContext}
          onSelectUserId={handleSelectUserId}
          onSelectStopName={handleSelectStopName}
          followSelected={followSelected}
          centerOnUserRequest={centerOnPlayerRequest}
          centerOnStopRequest={centerOnStopRequest}
          dotRadius={dotRadius}
          zoomToCursor={zoomToCursor}
          showStops={showStops}
          mapRef={mapRef}
          defaultViewRef={defaultViewRef}
          boundsRef={boundsRef}
        />
        <div className="map-overlay">
          {!hasServers && <div className="muted small map-empty">No servers available.</div>}
          {playersWithPos.length === 0 && hasServers && (
            <div className="muted small map-empty">No player coordinates for this server.</div>
          )}
        </div>
        <div className="map-overlay-ui" style={{ top: `${12 + Math.max(0, controlsTopOffset)}px` }}>
          <div className="map-controls">
            <button onClick={handleZoomIn} title="Zoom in">
              <Plus size={16} />
            </button>
            <button onClick={handleZoomOut} title="Zoom out">
              <Minus size={16} />
            </button>
            <button onClick={handleResetView} title="Reset view">
              <RotateCcw size={16} />
            </button>
            <button onClick={handleOpenMap} title="Open Map">
              <ExternalLink size={16} />
            </button>
            <button
              onClick={onToggleFullscreen}
              title={isFullscreen ? "Exit full screen" : "Full screen"}
            >
              <Maximize2 size={16} />
            </button>
            <button onClick={() => setShowSettings((v) => !v)} title="Map settings">
              <Settings size={16} />
            </button>
          </div>
          {showSettings && (
            <div className="map-settings">
              <div className="map-settings-row">
                <span>Zoom to cursor</span>
                <label className="toggle">
                  <input
                    type="checkbox"
                    checked={zoomToCursor}
                    onChange={(e) => setZoomToCursor(e.target.checked)}
                  />
                </label>
              </div>
              <div className="map-settings-row">
                <span>Dot size</span>
                <select value={dotSize} onChange={(e) => setDotSize(e.target.value as DotSize)}>
                  <option value="small">Small</option>
                  <option value="medium">Medium</option>
                  <option value="large">Large</option>
                </select>
              </div>
              <div className="map-settings-row">
                <span>Stops</span>
                <label className="toggle">
                  <input
                    type="checkbox"
                    checked={showStops}
                    onChange={(e) => setShowStops(e.target.checked)}
                  />
                </label>
              </div>
            </div>
          )}
          <RoutePathCapturePanel
            serverId={currentServer?.serverId ?? null}
            serverOptions={adminServerOptions}
            selectedPlayerId={highlightedPlayerId}
            selectedPlayerLabel={selectedPlayerLabelForAdmin}
            mapRef={mapRef}
          />
        </div>
      </div>
    </div>
  );

  if (isFullscreen) {
    return (
      <div className="map-fullscreen-overlay" onClick={onExitFullscreen}>
        <div className="map-fullscreen-inner" onClick={(e) => e.stopPropagation()}>
          {mapContent}
        </div>
      </div>
    );
  }

  return mapContent;
};

export default LiveMap;
