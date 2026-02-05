import React, { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import LiveMap from "./LiveMap";
import { useLivePlayers } from "./hooks/useLivePlayers";
import { globalStyles, shortenServerId, type Server } from "./dashboard";
import "./dashboardLayout.css";
import "./mapOnly.css";

const MapOnlyPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const { data, loading } = useLivePlayers(5000);
  const [selectedServerId, setSelectedServerId] = useState<string | null>(
    searchParams.get("server")
  );
  const [resizeTick, setResizeTick] = useState(0);

  useEffect(() => {
    const next = searchParams.get("server");
    if (next) {
      setSelectedServerId(next);
    }
  }, [searchParams]);

  useEffect(() => {
    if (!data?.servers?.length) return;
    if (selectedServerId && data.servers.some((s) => s.serverId === selectedServerId)) return;
    setSelectedServerId(data.servers[0].serverId);
  }, [data, selectedServerId]);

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

  const servers = useMemo<Server[]>(() => data?.servers || [], [data]);

  return (
    <div className="map-only">
      <style>{globalStyles}</style>
      <div className="map-only-root">
        <div className="map-only-body">
          <LiveMap
            servers={servers}
            selectedServerId={selectedServerId}
            onSelect={setSelectedServerId}
            highlightedPlayerId={null}
            followSelected={false}
            resizeKey={resizeTick}
            formatServerId={shortenServerId}
            hideToolbar
          />
          <div className="map-only-overlay">
            <div className="map-only-pill">
              <label htmlFor="map-only-server" className="map-only-label">
                Server
              </label>
              <select
                id="map-only-server"
                className="map-only-select"
                value={selectedServerId ?? ""}
                onChange={(e) => setSelectedServerId(e.target.value)}
              >
                {servers.map((server) => (
                  <option key={server.serverId} value={server.serverId}>
                    {shortenServerId(server.serverId)}
                  </option>
                ))}
              </select>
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
