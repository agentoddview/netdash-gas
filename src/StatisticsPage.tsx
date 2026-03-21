import React, { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import AppShell from "./components/AppShell";
import { Avatar } from "./components/Avatar";
import { globalStyles, shortenServerId, type GameState, type Server } from "./dashboard";
import { useTheme } from "./ThemeContext";
import { useAvatar } from "./hooks/useAvatar";
import {
  useStatsLeaderboard,
  useStatsOverview,
  useStatsTimeseries,
  type PlayerLeaderboardRow,
} from "./hooks/useStats";
import { useGameSlug } from "./GameContext";
import { nameColorForPlayer } from "./utils/nameColor";
import {
  Area,
  AreaChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

// TODO: Add AdminStatsPage for deeper reliability/crash metrics.

type TimeRangePreset = "1h" | "24h" | "7d" | "30d";

type CustomRange = { from: string | null; to: string | null };

type LeaderboardViewMode = "overview" | "leaderboards" | "per-server";

type RoleLegend = { role: string; count: number; share: number };

const DASHBOARD_API_BASE = import.meta.env.VITE_API_URL;

const roleOptions = [
  "Bus Operator",
  "Transit Police",
  "Supervisor",
  "Passenger",
  "Administration",
  "Lead Supervisor",
  "Developer",
  "Choosing",
];

const statsStyles = `
  .controls-panel {
    margin-bottom: 18px;
  }

  .controls-bar {
    display: flex;
    flex-wrap: wrap;
    gap: 12px;
    align-items: center;
  }

  .control-group {
    display: flex;
    flex-direction: column;
    gap: 8px;
    min-width: 200px;
  }

  .control-label {
    font-size: 13px;
    color: var(--muted);
    margin: 0;
  }

  .control-row {
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
  }

  .chip-btn {
    padding: 8px 12px;
    border-radius: 10px;
    border: 1px solid var(--border);
    background: rgba(255, 255, 255, 0.03);
    color: var(--text);
    cursor: pointer;
  }

  .chip-btn.active {
    background: rgba(76, 169, 255, 0.15);
    border-color: rgba(76, 169, 255, 0.4);
  }

  .controls-select,
  .controls-input {
    padding: 8px 10px;
    background: rgba(255, 255, 255, 0.05);
    border: 1px solid var(--border);
    border-radius: 10px;
    color: var(--text);
  }

  .metrics-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
    gap: 12px;
    margin-bottom: 20px;
  }

  .metric-card {
    background: linear-gradient(180deg, var(--panel), var(--panel-strong));
    border: 1px solid var(--border);
    border-radius: 14px;
    padding: 14px;
    box-shadow: var(--shadow);
    display: flex;
    flex-direction: column;
    gap: 6px;
    min-height: 120px;
  }

  .metric-label {
    color: var(--muted);
    margin: 0;
    font-size: 13px;
  }

  .metric-value {
    margin: 0;
    font-size: 26px;
    font-weight: 700;
  }

  .metric-subtext {
    color: var(--muted);
    font-size: 12px;
    margin: 0;
  }

  .chart-section {
    display: grid;
    gap: 12px;
    margin-bottom: 20px;
  }

  .chart-area {
    height: 320px;
    background: rgba(255, 255, 255, 0.02);
    border: 1px solid var(--border);
    border-radius: 12px;
    padding: 12px;
  }

  .legend-grid {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-top: 8px;
  }

  .legend-item {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    padding: 6px 10px;
    border-radius: 10px;
    border: 1px solid var(--border);
    background: rgba(255, 255, 255, 0.03);
    font-size: 13px;
  }

  .legend-swatch {
    width: 10px;
    height: 10px;
    border-radius: 999px;
  }

  .leaderboard-section {
    display: grid;
    gap: 12px;
  }

  .leaderboard-table {
    width: 100%;
    border-collapse: collapse;
  }

  .leaderboard-table th,
  .leaderboard-table td {
    padding: 10px;
    text-align: left;
    border-bottom: 1px solid var(--border);
  }

  .leaderboard-table tbody tr:hover {
    background: rgba(255, 255, 255, 0.04);
    cursor: pointer;
  }

  .inline-error {
    margin: 0;
    color: #fca5a5;
  }

  .view-toggle {
    display: flex;
    gap: 8px;
  }

  .pill-button {
    padding: 8px 12px;
    border-radius: 12px;
    border: 1px solid var(--border);
    background: rgba(255, 255, 255, 0.03);
    color: var(--text);
    cursor: pointer;
  }

  .pill-button.active {
    background: rgba(76, 169, 255, 0.15);
    border-color: rgba(76, 169, 255, 0.4);
  }

  .table-muted {
    color: var(--muted);
    font-size: 13px;
  }
`;

const formatNumber = (value: number | null | undefined) =>
  value === null || value === undefined ? "-" : value.toLocaleString();

const formatDuration = (seconds: number) => {
  if (!Number.isFinite(seconds)) return "-";
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  if (hrs === 0) return `${mins}m`;
  return `${hrs}h ${mins}m`;
};

const toLocalInputValue = (iso: string | null) => {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (v: number) => v.toString().padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours()
  )}:${pad(date.getMinutes())}`;
};

const formatTick = (value: string) => {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
};

const roleColors = ["#60a5fa", "#a78bfa", "#38bdf8", "#f97316", "#22c55e", "#e5e7eb"];

const StatisticsPage: React.FC = () => {
  const { theme } = useTheme();
  const gameSlug = useGameSlug();
  const navigate = useNavigate();
  const [timeRange, setTimeRange] = useState<TimeRangePreset>("24h");
  const [customRange, setCustomRange] = useState<CustomRange>({ from: null, to: null });
  const [selectedServerId, setSelectedServerId] = useState<string | null>(null);
  const [selectedRole, setSelectedRole] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<LeaderboardViewMode>("overview");
  const [servers, setServers] = useState<Server[]>([]);
  const [serversLoading, setServersLoading] = useState(false);
  const [serversError, setServersError] = useState<string | null>(null);

  const { from, to } = useMemo(() => {
    if (customRange.from && customRange.to) return { from: customRange.from, to: customRange.to };
    const now = new Date();
    const endIso = now.toISOString();
    const start = new Date(now);
    if (timeRange === "1h") start.setHours(start.getHours() - 1);
    else if (timeRange === "24h") start.setDate(start.getDate() - 1);
    else if (timeRange === "7d") start.setDate(start.getDate() - 7);
    else if (timeRange === "30d") start.setDate(start.getDate() - 30);
    return { from: start.toISOString(), to: endIso };
  }, [timeRange, customRange]);

  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();

    const loadServers = async () => {
      setServersLoading(true);
      setServersError(null);
      try {
        const res = await fetch(`${DASHBOARD_API_BASE}/dashboard/players?game=${encodeURIComponent(gameSlug)}`, {
          signal: controller.signal,
          cache: "no-store",
          credentials: "include",
        });
        if (!res.ok) {
          throw new Error("Failed to load servers");
        }
        const json = (await res.json()) as GameState;
        if (cancelled || controller.signal.aborted) return;
        setServers(json.servers ?? []);
      } catch (err) {
        if (cancelled || controller.signal.aborted) return;
        setServersError(err instanceof Error ? err.message : "Unable to load servers");
      } finally {
        if (cancelled || controller.signal.aborted) return;
        setServersLoading(false);
      }
    };

    void loadServers();
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [gameSlug]);

  const overview = useStatsOverview({ from, to, serverId: selectedServerId, role: selectedRole });
  const playersSeries = useStatsTimeseries({
    metric: "players_online",
    from,
    to,
    serverId: selectedServerId,
  });
  const serversSeries = useStatsTimeseries({
    metric: "servers_online",
    from,
    to,
    serverId: selectedServerId,
  });
  const roleSeries = useStatsTimeseries({
    metric: "role_online",
    from,
    to,
    serverId: selectedServerId,
    role: selectedRole ?? undefined,
  });
  const playerLeaderboard = useStatsLeaderboard({
    kind: "players",
    metric: "miles",
    from,
    to,
    role: selectedRole,
    serverId: selectedServerId,
    limit: 50,
  });
  const serverLeaderboard = useStatsLeaderboard({
    kind: "servers",
    from,
    to,
    serverId: selectedServerId,
    limit: 50,
  });

  const roleLegend = useMemo<RoleLegend[]>(() => {
    if (!overview.data?.roleBreakdown) return [];
    return Object.entries(overview.data.roleBreakdown)
      .map(([role, info]) => ({ role, count: info.count, share: info.share }))
      .sort((a, b) => b.count - a.count);
  }, [overview.data]);

  const roleAreaKeys = useMemo(() => {
    const totals = new Map<string, number>();
    roleSeries.data?.points.forEach((p) => {
      if (!p.byRole) return;
      Object.entries(p.byRole).forEach(([role, value]) => {
        totals.set(role, (totals.get(role) ?? 0) + value);
      });
    });
    return Array.from(totals.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, roleColors.length)
      .map(([role]) => role);
  }, [roleSeries.data]);

  const roleAreaData = useMemo(() => {
    return (roleSeries.data?.points ?? []).map((p) => {
      const entry: Record<string, number | string> = { t: p.t };
      roleAreaKeys.forEach((key) => {
        entry[key] = p.byRole?.[key] ?? 0;
      });
      return entry;
    });
  }, [roleSeries.data, roleAreaKeys]);

  const selectedServerRow = useMemo(
    () => serverLeaderboard.data?.rows.find((row) => row.serverId === selectedServerId),
    [serverLeaderboard.data, selectedServerId]
  );

  const axisColor = theme === "light" ? "#0f172a" : "#e5e7eb";
  const gridColor = theme === "light" ? "#e2e8f0" : "#1f2937";

  const combinedStyles = `${globalStyles}\n${statsStyles}`;

  return (
    <AppShell
      headerProps={{
        activeTab: "statistics",
        showLiveDot: true,
        liveLabel: overview.loading ? "Syncing" : "Live",
        title: "Statistics",
      }}
      styles={combinedStyles}
    >
      <section className="panel controls-panel">
        <div className="panel-header">
          <div>
            <p className="muted small">Network statistics</p>
            <h2>Statistics</h2>
            <p className="muted">Explore trends, leaderboards, and per-server performance.</p>
          </div>
          <div className="view-toggle">
            {(["overview", "leaderboards", "per-server"] as LeaderboardViewMode[]).map((mode) => (
              <button
                key={mode}
                className={`pill-button ${viewMode === mode ? "active" : ""}`}
                onClick={() => setViewMode(mode)}
              >
                {mode === "overview" && "Overview"}
                {mode === "leaderboards" && "Leaderboards"}
                {mode === "per-server" && "Per Server"}
              </button>
            ))}
          </div>
        </div>

        <div className="controls-bar">
          <div className="control-group">
            <p className="control-label">Time range</p>
            <div className="control-row">
              {(["1h", "24h", "7d", "30d"] as TimeRangePreset[]).map((preset) => (
                <button
                  key={preset}
                  className={`chip-btn ${timeRange === preset ? "active" : ""}`}
                  onClick={() => {
                    setTimeRange(preset);
                    setCustomRange({ from: null, to: null });
                  }}
                >
                  {preset}
                </button>
              ))}
            </div>
          </div>

          <div className="control-group">
            <p className="control-label">Custom range (optional)</p>
            <div className="control-row">
              <input
                type="datetime-local"
                className="controls-input"
                value={toLocalInputValue(customRange.from)}
                onChange={(e) =>
                  setCustomRange((prev) => ({
                    ...prev,
                    from: e.target.value ? new Date(e.target.value).toISOString() : null,
                  }))
                }
              />
              <input
                type="datetime-local"
                className="controls-input"
                value={toLocalInputValue(customRange.to)}
                onChange={(e) =>
                  setCustomRange((prev) => ({
                    ...prev,
                    to: e.target.value ? new Date(e.target.value).toISOString() : null,
                  }))
                }
              />
              <button
                className="chip-btn"
                onClick={() => setCustomRange({ from: null, to: null })}
              >
                Clear
              </button>
            </div>
          </div>

          <div className="control-group">
            <p className="control-label">Server</p>
            <select
              className="controls-select"
              value={selectedServerId ?? ""}
              onChange={(e) => setSelectedServerId(e.target.value || null)}
            >
              <option value="">All servers</option>
              {servers.map((server) => (
                <option key={server.serverId} value={server.serverId}>
                  {shortenServerId(server.serverId)}
                </option>
              ))}
            </select>
            {serversLoading && <p className="table-muted">Loading servers...</p>}
            {serversError && <p className="inline-error">Error: {serversError}</p>}
          </div>

          <div className="control-group">
            <p className="control-label">Role</p>
            <select
              className="controls-select"
              value={selectedRole ?? ""}
              onChange={(e) => setSelectedRole(e.target.value || null)}
            >
              <option value="">All roles</option>
              {roleOptions.map((role) => (
                <option key={role} value={role}>
                  {role}
                </option>
              ))}
            </select>
          </div>
        </div>
      </section>

      {viewMode !== "leaderboards" && (
        <>
          <section className="metrics-grid">
            <MetricCard label="Peak players online" value={formatNumber(overview.data?.onlinePeak)} />
            <MetricCard
              label="Average players online"
              value={formatNumber(overview.data?.onlineAverage)}
            />
            <MetricCard label="Unique players" value={formatNumber(overview.data?.uniquePlayers)} />
            <MetricCard label="Total miles driven" value={formatNumber(overview.data?.totalMiles)} />
            <MetricCard
              label="Peak servers online"
              value={formatNumber(overview.data?.serversOnlinePeak)}
            />
            <MetricCard
              label="Average servers online"
              value={formatNumber(overview.data?.serversOnlineAverage)}
            />
          </section>

          {overview.error && <p className="inline-error">Error: {overview.error}</p>}

          {roleLegend.length > 0 && (
            <section className="panel">
              <div className="panel-header">
                <div>
                  <p className="muted small">Roles</p>
                  <h2>Role breakdown</h2>
                  <p className="muted">Share of players in the selected window.</p>
                </div>
              </div>
              <div className="legend-grid">
                {roleLegend.map((item, index) => (
                <div key={item.role} className="legend-item">
                  <span
                    className="legend-swatch"
                    style={{ background: roleColors[index % roleColors.length] }}
                  />
                  <span>{item.role}</span>
                  <span className="table-muted">
                    {`${Math.round(item.share * 1000) / 10}%`}
                  </span>
                </div>
              ))}
            </div>
          </section>
        )}

          <section className="chart-section">
            <div className="panel">
              <div className="panel-header">
                <div>
                  <p className="muted small">Players</p>
                  <h2>Players online over time</h2>
                  <p className="muted">Live player counts for the selected filters.</p>
                </div>
              </div>
              <div className="chart-area">
                {playersSeries.loading && <p className="muted">Loading chart...</p>}
                {playersSeries.error && <p className="inline-error">Error: {playersSeries.error}</p>}
                {!playersSeries.loading && !playersSeries.data?.points.length && (
                  <p className="muted">No data in this range.</p>
                )}
                {playersSeries.data?.points.length ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={playersSeries.data.points}>
                      <CartesianGrid stroke={gridColor} strokeDasharray="3 3" />
                      <XAxis
                        dataKey="t"
                        tickFormatter={formatTick}
                        stroke={axisColor}
                        minTickGap={16}
                      />
                      <YAxis stroke={axisColor} allowDecimals={false} />
                      <Tooltip labelFormatter={(label) => formatTick(String(label))} />
                      <Legend />
                      <Line
                        type="monotone"
                        dataKey="value"
                        name="Players online"
                        stroke="#60a5fa"
                        dot={false}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                ) : null}
              </div>
            </div>

            <div className="panel">
              <div className="panel-header">
                <div>
                  <p className="muted small">Servers</p>
                  <h2>Servers online over time</h2>
                  <p className="muted">Server availability for the selected range.</p>
                </div>
              </div>
              <div className="chart-area">
                {serversSeries.loading && <p className="muted">Loading chart...</p>}
                {serversSeries.error && <p className="inline-error">Error: {serversSeries.error}</p>}
                {!serversSeries.loading && !serversSeries.data?.points.length && (
                  <p className="muted">No data in this range.</p>
                )}
                {serversSeries.data?.points.length ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={serversSeries.data.points}>
                      <CartesianGrid stroke={gridColor} strokeDasharray="3 3" />
                      <XAxis
                        dataKey="t"
                        tickFormatter={formatTick}
                        stroke={axisColor}
                        minTickGap={16}
                      />
                      <YAxis stroke={axisColor} allowDecimals={false} />
                      <Tooltip labelFormatter={(label) => formatTick(String(label))} />
                      <Legend />
                      <Line
                        type="monotone"
                        dataKey="value"
                        name="Servers online"
                        stroke="#a78bfa"
                        dot={false}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                ) : null}
              </div>
            </div>

            <div className="panel">
              <div className="panel-header">
                <div>
                  <p className="muted small">Roles</p>
                  <h2>Role distribution over time</h2>
                  <p className="muted">Stacked view for the most common roles.</p>
                </div>
              </div>
              <div className="chart-area">
                {roleSeries.loading && <p className="muted">Loading chart...</p>}
                {roleSeries.error && <p className="inline-error">Error: {roleSeries.error}</p>}
                {!roleSeries.loading && !roleAreaData.length && (
                  <p className="muted">No data in this range.</p>
                )}
                {roleAreaData.length ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={roleAreaData} stackOffset="expand">
                      <CartesianGrid stroke={gridColor} strokeDasharray="3 3" />
                      <XAxis
                        dataKey="t"
                        tickFormatter={formatTick}
                        stroke={axisColor}
                        minTickGap={16}
                      />
                      <YAxis tickFormatter={(v) => `${Math.round(Number(v) * 100)}%`} stroke={axisColor} />
                      <Tooltip
                        labelFormatter={(label) => formatTick(String(label))}
                        formatter={(value: number) => `${Math.round(value * 100)}%`}
                      />
                      <Legend />
                      {roleAreaKeys.map((key, index) => (
                        <Area
                          key={key}
                          type="monotone"
                          dataKey={key}
                          stackId="1"
                          stroke={roleColors[index % roleColors.length]}
                          fill={roleColors[index % roleColors.length]}
                        />
                      ))}
                    </AreaChart>
                  </ResponsiveContainer>
                ) : null}
              </div>
            </div>
          </section>
        </>
      )}

      {viewMode === "leaderboards" && (
        <section className="panel leaderboard-section">
          <div className="panel-header">
            <div>
              <p className="muted small">Leaderboards</p>
              <h2>Top players and servers</h2>
              <p className="muted">Ranks are limited to the selected time window and filters.</p>
            </div>
          </div>

          {playerLeaderboard.error && <p className="inline-error">Error: {playerLeaderboard.error}</p>}
          {playerLeaderboard.loading && <p className="muted">Loading player leaderboard...</p>}
          {!playerLeaderboard.loading && (
            <div>
              <h3>Players</h3>
              <table className="leaderboard-table">
                <thead>
                    <tr>
                      <th>#</th>
                      <th>Avatar</th>
                      <th>Username</th>
                      <th>Role</th>
                      <th>Vehicle</th>
                      <th>Speed</th>
                      <th>Miles</th>
                      <th>Cash</th>
                      <th>Time online</th>
                      <th>Sessions</th>
                    </tr>
                </thead>
                <tbody>
                  {playerLeaderboard.data?.rows.map((row, idx) => (
                    <PlayerLeaderboardRowItem
                      key={row.robloxUserId}
                      row={row}
                      rank={idx + 1}
                      onClick={() => navigate(`/players/${row.robloxUserId}`)}
                    />
                  ))}
                  {!playerLeaderboard.data?.rows.length && (
                    <tr>
                      <td colSpan={10} className="table-muted">
                        No player data for this range.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}

          {serverLeaderboard.error && <p className="inline-error">Error: {serverLeaderboard.error}</p>}
          {serverLeaderboard.loading && <p className="muted">Loading server leaderboard...</p>}
          {!serverLeaderboard.loading && (
            <div>
              <h3>Servers</h3>
              <table className="leaderboard-table">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Server</th>
                    <th>Peak players</th>
                    <th>Average players</th>
                    <th>Sessions</th>
                    <th>Total miles</th>
                  </tr>
                </thead>
                <tbody>
                  {serverLeaderboard.data?.rows.map((row, idx) => (
                    <tr key={row.serverId}>
                      <td>{idx + 1}</td>
                      <td>{row.name || shortenServerId(row.serverId)}</td>
                      <td>{formatNumber(row.peakPlayers)}</td>
                      <td>{formatNumber(row.averagePlayers)}</td>
                      <td>{formatNumber(row.sessions)}</td>
                      <td>{formatNumber(row.totalMiles)}</td>
                    </tr>
                  ))}
                  {!serverLeaderboard.data?.rows.length && (
                    <tr>
                      <td colSpan={6} className="table-muted">
                        No server data for this range.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {viewMode === "per-server" && (
        <section className="panel leaderboard-section">
          <div className="panel-header">
            <div>
              <p className="muted small">Per server</p>
              <h2>Server drill-down</h2>
              <p className="muted">Focus on a specific server to inspect player activity.</p>
            </div>
          </div>
          {!selectedServerId && <p className="muted">Select a server above to view per-server statistics.</p>}
          {selectedServerId && (
            <>
              <div className="metrics-grid">
                <MetricCard
                  label="Server"
                  value={selectedServerRow?.name || shortenServerId(selectedServerId)}
                  subtext={selectedServerRow?.placeId ? `Place ${selectedServerRow.placeId}` : undefined}
                />
                <MetricCard
                  label="Peak players"
                  value={formatNumber(selectedServerRow?.peakPlayers)}
                />
                <MetricCard
                  label="Average players"
                  value={formatNumber(selectedServerRow?.averagePlayers)}
                />
                <MetricCard
                  label="Sessions"
                  value={formatNumber(selectedServerRow?.sessions)}
                />
                <MetricCard
                  label="Total miles"
                  value={formatNumber(selectedServerRow?.totalMiles)}
                />
              </div>
              <div>
                <h3>Players on this server</h3>
                {playerLeaderboard.loading && <p className="muted">Loading player leaderboard...</p>}
                {playerLeaderboard.error && <p className="inline-error">Error: {playerLeaderboard.error}</p>}
                {!playerLeaderboard.loading && (
                  <table className="leaderboard-table">
                    <thead>
                    <tr>
                      <th>#</th>
                      <th>Avatar</th>
                      <th>Username</th>
                      <th>Role</th>
                      <th>Vehicle</th>
                      <th>Speed</th>
                      <th>Miles</th>
                      <th>Cash</th>
                      <th>Time online</th>
                      <th>Sessions</th>
                    </tr>
                    </thead>
                    <tbody>
                      {playerLeaderboard.data?.rows.map((row, idx) => (
                        <PlayerLeaderboardRowItem
                          key={row.robloxUserId}
                          row={row}
                          rank={idx + 1}
                          onClick={() => navigate(`/players/${row.robloxUserId}`)}
                        />
                      ))}
                      {!playerLeaderboard.data?.rows.length && (
                        <tr>
                      <td colSpan={10} className="table-muted">
                        No player data for this server and range.
                      </td>
                    </tr>
                      )}
                    </tbody>
                  </table>
                )}
              </div>
            </>
          )}
        </section>
      )}
    </AppShell>
  );
};

const MetricCard: React.FC<{ label: string; value: React.ReactNode; subtext?: string }> = ({
  label,
  value,
  subtext,
}) => (
  <div className="metric-card">
    <p className="metric-label">{label}</p>
    <p className="metric-value">{value}</p>
    {subtext && <p className="metric-subtext">{subtext}</p>}
  </div>
);

const PlayerLeaderboardRowItem: React.FC<{
  row: PlayerLeaderboardRow;
  rank: number;
  onClick: () => void;
}> = ({ row, rank, onClick }) => {
  const { avatarUrl } = useAvatar(row.robloxUserId);
  const nameColor = nameColorForPlayer({ role: row.role });
  const vehicleDisplay = row.vehicle ?? null;
  const speedValue = typeof row.speed === "number" ? row.speed : null;
  const speedDisplay = speedValue === null ? "—" : `${Math.round(speedValue)} mph`;
  const milesValue = typeof row.miles === "number" ? row.miles : null;

  return (
    <tr onClick={onClick}>
      <td>{rank}</td>
      <td>
        <Avatar src={avatarUrl ?? ""} alt={row.username} className="avatar" />
      </td>
      <td style={nameColor ? { color: nameColor, fontWeight: 600 } : { fontWeight: 600 }}>
        {row.username}
      </td>
      <td>{row.role ?? "-"}</td>
      <td>{vehicleDisplay ?? "—"}</td>
      <td>{speedDisplay}</td>
      <td>{formatNumber(milesValue)}</td>
      <td>{formatNumber(row.cash)}</td>
      <td>{formatDuration(row.timeOnlineSeconds)}</td>
      <td>{formatNumber(row.sessions)}</td>
    </tr>
  );
};

export default StatisticsPage;
