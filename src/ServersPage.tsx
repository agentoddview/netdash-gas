import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";

import { globalStyles, shortenServerId, getJoinUrl } from "./dashboard";
import type { Server, Player, GameState } from "./dashboard";
import AppShell from "./components/AppShell";
import { Avatar } from "./components/Avatar";
import CompactProgressRow from "./components/CompactProgressRow";
import ServerModerationModal from "./components/ServerModerationModal";
import { useAuth } from "./AuthGate";
import { useDashboardPreferences } from "./DashboardPreferencesContext";
import { createDashboardServerState } from "./dashboardNavigation";
import { useGameSlug } from "./GameContext";
import { useAvatar } from "./hooks/useAvatar";
import { buildRouteProgressFromLiveData } from "./routeProgress/routeProgress";
import { nameColorForPlayer } from "./utils/nameColor";

type RoleRowProps = {
  label: string;
  count: number;
  color: string;
};

const API_BASE = import.meta.env.VITE_API_URL;

const RoleRow: React.FC<RoleRowProps> = ({ label, count, color }) => {
  if (count === 0) return null;
  return (
    <div className="role-row" style={{ background: color }}>
      <span className="role-row-label">{label}</span>
      <span className="role-row-count">{count}</span>
    </div>
  );
};

const ServerPlayerCompactRow: React.FC<{
  player: Player;
  onClick: (event: React.MouseEvent<HTMLButtonElement>) => void;
}> = ({ player, onClick }) => {
  const { avatarUrl } = useAvatar(player.userId);
  const displayName = player.displayName || player.username;
  const nameColor = nameColorForPlayer({
    groupRank: player.rank ? Number(player.rank) : undefined,
    role: player.role,
  });
  const snapshot = useMemo(
    () =>
      buildRouteProgressFromLiveData({
        routeCode: player.routeCode ?? null,
        orderedStops: player.orderedRouteStops ?? null,
        currentStop: player.currentStopCode ?? null,
        nextStop: player.nextStop ?? null,
      }),
    [player.currentStopCode, player.nextStop, player.orderedRouteStops, player.routeCode]
  );

  return (
    <CompactProgressRow
      avatar={<Avatar src={avatarUrl ?? ""} alt={`${displayName} avatar`} className="avatar" />}
      primary={displayName}
      secondary={
        <span style={nameColor ? { color: nameColor } : undefined}>@{player.username}</span>
      }
      tertiary={player.team || player.role || "No team"}
      routeLabel={player.routeCode ?? "N/A"}
      contextLabel={player.currentStopCode ?? player.nextStop ?? "No stop data"}
      snapshot={snapshot}
      onClick={onClick}
    />
  );
};

const ServersPage: React.FC = () => {
  const [servers, setServers] = useState<Server[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const navigate = useNavigate();
  const { user } = useAuth();
  const { compactLists, detailedServerView } = useDashboardPreferences();
  const gameSlug = useGameSlug();
  const canModerateServers = !!user?.permissions?.canModerate;
  const [modServerId, setModServerId] = useState<string | null>(null);
  const [modServerName, setModServerName] = useState<string>("");

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(`${API_BASE}/dashboard/players?game=${encodeURIComponent(gameSlug)}`, {
          credentials: "include",
          cache: "no-store",
        });
        if (!res.ok) throw new Error("Failed to load servers");
        const data = (await res.json()) as GameState;
        setServers(data.servers || []);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Failed to load servers");
      } finally {
        setLoading(false);
      }
    };
    void load();
  }, [gameSlug]);

  const filteredServers = useMemo(() => {
    const term = search.toLowerCase();
    if (!term) return servers;
    return servers.filter(
      (s) =>
        s.serverId.toLowerCase().includes(term) ||
        shortenServerId(s.serverId).toLowerCase().includes(term)
    );
  }, [servers, search]);

  const roleCounts = (players: Player[]) => {
    const busOperatorsCount = players.filter((p) => p.team === "Bus Operator").length;
    const transitPoliceCount = players.filter((p) => p.team === "Transit Police").length;
    const passengersCount = players.filter((p) => p.team === "Passenger").length;
    const choosingCount = players.filter((p) => p.team === "Choosing").length;
    return { busOperatorsCount, transitPoliceCount, passengersCount, choosingCount };
  };

  return (
    <AppShell
      headerProps={{
        activeTab: "servers",
        showLiveDot: true,
        liveLabel: loading ? "Syncing" : "Live",
        title: "Our Servers",
      }}
      styles={globalStyles}
    >
      <div className="servers-page-glass">
        <div className="servers-search">
          <input
            type="text"
            placeholder="Enter a server name"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <button aria-label="Search">Search</button>
        </div>

        {loading && <p className="muted">Loading servers...</p>}
        {error && <p className="muted">Error: {error}</p>}

        {!loading && !error && filteredServers.length === 0 && (
          <p className="muted">No servers found.</p>
        )}

        {!loading && !error && filteredServers.length > 0 && (
          <div className="servers-grid">
            {filteredServers.map((server) => {
              const totalPlayers = server.players?.length || 0;
              const { busOperatorsCount, transitPoliceCount, passengersCount, choosingCount } =
                roleCounts(server.players || []);
              const hasRoles =
                busOperatorsCount + transitPoliceCount + passengersCount + choosingCount > 0;
              return (
                <div
                  key={server.serverId}
                  className="server-card-grid"
                  style={{ cursor: "pointer" }}
                  onClick={() =>
                    navigate("/", {
                      state: createDashboardServerState(server.serverId),
                    })
                  }
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      navigate("/", {
                        state: createDashboardServerState(server.serverId),
                      });
                    }
                  }}
                >
                  <div className="server-card-grid-header">
                    <div>
                      <p className="muted small">Server</p>
                      <h3>{shortenServerId(server.serverId)}</h3>
                    </div>
                    <div className="server-card-grid-actions">
                      {canModerateServers ? (
                        <button
                          className="view-map"
                          onClick={(e) => {
                            e.stopPropagation();
                            setModServerId(server.serverId);
                            setModServerName(shortenServerId(server.serverId));
                          }}
                        >
                          Tools
                        </button>
                      ) : null}
                      <div className="pill">{totalPlayers} players</div>
                      {getJoinUrl(server) ? (
                        <a
                          className="join-button"
                          href={getJoinUrl(server) ?? "#"}
                          onClick={(e) => e.stopPropagation()}
                        >
                          Join
                        </a>
                      ) : null}
                    </div>
                  </div>
                  {hasRoles ? (
                    !detailedServerView ? (
                      <div style={{ display: "grid", gap: 10 }}>
                        {(server.players || []).map((player) => (
                          <ServerPlayerCompactRow
                            key={`${server.serverId}-${player.userId}`}
                            player={player}
                            onClick={(event) => {
                              event.stopPropagation();
                              navigate(`/players/${player.userId}`);
                            }}
                          />
                        ))}
                      </div>
                    ) : (
                      <div className="role-rows">
                        <RoleRow label="Bus Operators" count={busOperatorsCount} color="#facc15" />
                        <RoleRow label="Transit Police" count={transitPoliceCount} color="#00A8FF" />
                        <RoleRow label="Passengers" count={passengersCount} color="#ffffff" />
                        <RoleRow label="Choosing" count={choosingCount} color="#9ca3af" />
                      </div>
                    )
                  ) : (
                    <p className="muted">None of the players on this server have joined a role yet.</p>
                  )}
                  {hasRoles && detailedServerView && compactLists ? (
                    <div style={{ display: "grid", gap: 10, marginTop: 12 }}>
                      {(server.players || []).map((player) => (
                        <ServerPlayerCompactRow
                          key={`${server.serverId}-${player.userId}`}
                          player={player}
                          onClick={(event) => {
                            event.stopPropagation();
                            navigate(`/players/${player.userId}`);
                          }}
                        />
                      ))}
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        )}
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

export default ServersPage;
