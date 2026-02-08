import React, { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import LiveMap from "./LiveMap";
import { useLivePlayers } from "./hooks/useLivePlayers";
import { globalStyles, shortenServerId, type Player, type Server } from "./dashboard";
import "./dashboardLayout.css";
import "./mapOnly.css";

const parsePlayerParam = (value: string | null): number | null => {
  if (!value) return null;
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) return null;
  return Math.trunc(parsed);
};

const MapOnlyPage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const { data, loading } = useLivePlayers(5000);
  const [selectedServerId, setSelectedServerId] = useState<string | null>(
    searchParams.get("server")
  );
  const [selectedPlayerId, setSelectedPlayerId] = useState<number | null>(
    parsePlayerParam(searchParams.get("player"))
  );
  const [resizeTick, setResizeTick] = useState(0);

  useEffect(() => {
    const nextServer = searchParams.get("server");
    const nextPlayer = parsePlayerParam(searchParams.get("player"));
    if (nextServer && nextServer !== selectedServerId) {
      setSelectedServerId(nextServer);
    }
    if (nextPlayer !== selectedPlayerId) {
      setSelectedPlayerId(nextPlayer);
    }
  }, [searchParams]);

  useEffect(() => {
    if (!data?.servers?.length) return;
    if (selectedServerId && data.servers.some((s) => s.serverId === selectedServerId)) return;
    setSelectedServerId(data.servers[0].serverId);
  }, [data, selectedServerId]);

  const servers = useMemo<Server[]>(() => data?.servers || [], [data]);
  const currentServer = useMemo(
    () => servers.find((server) => server.serverId === selectedServerId) ?? servers[0] ?? null,
    [servers, selectedServerId]
  );
  const currentPlayers = useMemo<Player[]>(() => currentServer?.players ?? [], [currentServer]);
  const playerOptions = useMemo(
    () =>
      [...currentPlayers].sort((a, b) => {
        const aName = a.displayName || a.username;
        const bName = b.displayName || b.username;
        return aName.localeCompare(bName);
      }),
    [currentPlayers]
  );

  useEffect(() => {
    if (!currentServer) return;
    if (!selectedPlayerId) return;
    const isStillOnServer = currentPlayers.some((player) => player.userId === selectedPlayerId);
    if (!isStillOnServer) {
      setSelectedPlayerId(null);
    }
  }, [currentPlayers, currentServer, selectedPlayerId]);

  useEffect(() => {
    const next = new URLSearchParams(searchParams);
    if (selectedServerId) {
      next.set("server", selectedServerId);
    } else {
      next.delete("server");
    }
    if (selectedPlayerId !== null) {
      next.set("player", String(selectedPlayerId));
    } else {
      next.delete("player");
    }
    if (next.toString() !== searchParams.toString()) {
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, selectedPlayerId, selectedServerId, setSearchParams]);

  useEffect(() => {
    document.body.classList.add("map-only-page");
    const handleResize = () => {
      setResizeTick((tick) => tick + 1);
    };
    window.addEventListener("resize", handleResize);
    requestAnimationFrame(handleResize);
    return () => {
      window.removeEventListener("resize", handleResize);
      document.body.classList.remove("map-only-page");
    };
  }, []);

  const handleSelectServer = (nextServerId: string) => {
    setSelectedServerId(nextServerId);
    setSelectedPlayerId((prev) => {
      if (prev === null) return null;
      const nextServer = servers.find((server) => server.serverId === nextServerId);
      const isStillPresent = nextServer?.players?.some((player) => player.userId === prev) ?? false;
      return isStillPresent ? prev : null;
    });
  };

  const handleSelectPlayer = (value: number | null | ((prev: number | null) => number | null)) => {
    setSelectedPlayerId((prev) => (typeof value === "function" ? value(prev) : value));
  };

  return (
    <div className="map-only">
      <style>{globalStyles}</style>
      <div className="map-only-root">
        <div className="map-only-body">
          <LiveMap
            servers={servers}
            selectedServerId={selectedServerId}
            onSelect={handleSelectServer}
            highlightedPlayerId={selectedPlayerId}
            onSelectPlayer={handleSelectPlayer}
            followSelected={false}
            resizeKey={resizeTick}
            formatServerId={shortenServerId}
            hideToolbar
          />
          <div className="map-only-overlay">
            <div className="map-only-controls">
              <div className="map-only-pill">
                <label htmlFor="map-only-server" className="map-only-label">
                  Server
                </label>
                <select
                  id="map-only-server"
                  className="map-only-select"
                  value={selectedServerId ?? ""}
                  onChange={(e) => handleSelectServer(e.target.value)}
                >
                  {servers.map((server) => (
                    <option key={server.serverId} value={server.serverId}>
                      {shortenServerId(server.serverId)}
                    </option>
                  ))}
                </select>
              </div>
              <div className="map-only-pill">
                <label htmlFor="map-only-player" className="map-only-label">
                  Player
                </label>
                <select
                  id="map-only-player"
                  className="map-only-select"
                  value={selectedPlayerId ?? ""}
                  onChange={(e) => {
                    const next = e.target.value;
                    setSelectedPlayerId(next ? Number(next) : null);
                  }}
                >
                  <option value="">Clear</option>
                  {playerOptions.map((player) => (
                    <option key={player.userId} value={player.userId}>
                      {(player.displayName || player.username).trim()} - {player.role || player.team || "Unknown"}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>
          {loading && servers.length === 0 && (
            <div className="map-only-loading">Loading servers...</div>
          )}
        </div>
      </div>
    </div>
  );
};

export default MapOnlyPage;
