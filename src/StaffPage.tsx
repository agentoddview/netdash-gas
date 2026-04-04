import React, { useState, useEffect, useMemo } from "react";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import { Shield } from "lucide-react";
import AppShell from "./components/AppShell";
import { globalStyles } from "./dashboard";
import ModerationPage, { moderationStyles } from "./ModerationPage";
import { useAuth } from "./AuthGate";
import { useLivePlayers } from "./hooks/useLivePlayers";
import {
  useActiveShifts,
  useLeaderboard,
  useStartShift,
  useEndShift,
  useModerations,
  useCreateModeration,
  useEditModeration,
  useDeleteModeration,
  useLoas,
  useRequestLoa,
  useDecideLoa,
  useEndLoaEarly,
  useStrikes,
  useIssueStrike,
  useRemoveStrike,
  useModStats,
  usePresence,
  useSupervisors,
  useScheduledShifts,
  useCreateScheduledShift,
  useCancelScheduledShift,
  useDelayScheduledShift,
  useStopScheduledShift,
} from "./hooks/useStaffData";
import {
  isStaffTab,
  STAFF_CONTROL_CENTER_TARGET,
  type StaffRouteState,
  type StaffTab,
} from "./staffNavigation";

const PUNISHMENT_OPTIONS = [
  "Warning",
  "Mute",
  "Kick",
  "Server Ban",
  "Time Ban",
  "Global Ban",
];

const LOA_STATUS_COLORS: Record<string, string> = {
  pending: "#f39c12",
  approved: "#2ecc71",
  denied: "#e74c3c",
  ended: "#95a5a6",
};

const QUOTA_COLORS: Record<string, string> = {
  pass: "#2ecc71",
  warn: "#f39c12",
  fail: "#e74c3c",
};

const QUOTA_ICONS: Record<string, string> = {
  pass: "\u2705",
  warn: "\ud83d\udfe8",
  fail: "\u274c",
};

function formatDuration(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleString();
}

function formatShortDate(iso: string): string {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function getRoleColor(level: number): string {
  switch (level) {
    case 4:
      return "#e74c3c";
    case 3:
      return "#9b59b6";
    case 2:
      return "#e74c3c";
    default:
      return "#e67e22";
  }
}

// ─── Styles ────────────────────────────────────────────────────────────────────

const staffStyles = `
  .staff-page { max-width: 1200px; margin: 0 auto; min-height: calc(100vh - 200px); }

  .staff-tabs {
    display: flex;
    gap: 6px;
    margin-bottom: 20px;
    overflow-x: auto;
    -webkit-overflow-scrolling: touch;
    scrollbar-width: none;
    justify-content: center;
  }
  .staff-tabs::-webkit-scrollbar { display: none; }

  .staff-tab {
    padding: 10px 16px;
    border-radius: 10px;
    border: 1px solid var(--border);
    background: rgba(255,255,255,0.04);
    color: var(--text);
    cursor: pointer;
    white-space: nowrap;
    font-size: 14px;
    font-weight: 500;
    font-family: inherit;
  }
  .staff-tab--active {
    background: rgba(76, 169, 255, 0.18);
    border-color: rgba(76, 169, 255, 0.6);
  }

  .staff-card {
    background: linear-gradient(180deg, var(--panel), var(--panel-strong));
    border: 1px solid var(--border);
    border-radius: 14px;
    padding: 18px;
    box-shadow: var(--shadow);
    margin-bottom: 16px;
  }

  .staff-card h3 {
    margin: 0 0 12px 0;
    font-size: 15px;
    color: var(--muted);
    text-transform: uppercase;
    letter-spacing: 0.06em;
  }

  .staff-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
    gap: 16px;
  }

  .staff-stat {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  .staff-stat-label {
    font-size: 12px;
    color: var(--muted);
    text-transform: uppercase;
    letter-spacing: 0.06em;
  }
  .staff-stat-value {
    font-size: 28px;
    font-weight: 700;
  }

  .staff-table {
    width: 100%;
    border-collapse: collapse;
    font-size: 14px;
  }
  .staff-table th {
    text-align: left;
    padding: 10px 12px;
    color: var(--muted);
    font-size: 12px;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    border-bottom: 1px solid var(--border);
    white-space: nowrap;
  }
  .staff-table td {
    padding: 10px 12px;
    border-bottom: 1px solid var(--border);
    vertical-align: middle;
  }
  .staff-table tbody tr:hover {
    background: rgba(255,255,255,0.03);
  }

  .staff-badge {
    display: inline-block;
    padding: 3px 10px;
    border-radius: 999px;
    font-size: 12px;
    font-weight: 600;
    color: #fff;
  }

  .staff-btn {
    padding: 8px 16px;
    border-radius: 10px;
    border: 1px solid var(--border);
    background: rgba(255,255,255,0.06);
    color: var(--text);
    cursor: pointer;
    font-size: 13px;
    font-weight: 500;
    font-family: inherit;
    transition: background 0.15s;
  }
  .staff-btn:hover { background: rgba(255,255,255,0.12); }
  .staff-btn:disabled { opacity: 0.5; cursor: not-allowed; }

  .staff-btn--primary {
    background: rgba(76, 169, 255, 0.2);
    border-color: rgba(76, 169, 255, 0.5);
  }
  .staff-btn--primary:hover { background: rgba(76, 169, 255, 0.3); }

  .staff-btn--danger {
    background: rgba(231, 76, 60, 0.2);
    border-color: rgba(231, 76, 60, 0.5);
  }
  .staff-btn--danger:hover { background: rgba(231, 76, 60, 0.3); }

  .staff-btn--success {
    background: rgba(46, 204, 113, 0.2);
    border-color: rgba(46, 204, 113, 0.5);
  }
  .staff-btn--success:hover { background: rgba(46, 204, 113, 0.3); }

  .staff-input, .staff-select, .staff-textarea {
    padding: 8px 12px;
    border-radius: 10px;
    border: 1px solid var(--border);
    background: rgba(255,255,255,0.05);
    color: var(--text);
    font-size: 14px;
    font-family: inherit;
    outline: none;
    width: 100%;
  }
  .staff-input:focus, .staff-select:focus, .staff-textarea:focus {
    border-color: rgba(76, 169, 255, 0.5);
  }
  .staff-textarea { min-height: 80px; resize: vertical; }

  .staff-modal-backdrop {
    position: fixed;
    inset: 0;
    background: rgba(0,0,0,0.6);
    display: grid;
    place-items: center;
    z-index: 1000;
    padding: 16px;
  }
  .staff-modal {
    background: var(--panel);
    border: 1px solid var(--border);
    border-radius: 16px;
    padding: 24px;
    width: min(100%, 480px);
    box-shadow: var(--shadow);
  }
  .staff-modal h2 {
    margin: 0 0 16px 0;
    font-size: 20px;
  }
  .staff-modal-field {
    margin-bottom: 14px;
  }
  .staff-modal-field label {
    display: block;
    font-size: 13px;
    color: var(--muted);
    margin-bottom: 6px;
  }
  .staff-modal-actions {
    display: flex;
    gap: 8px;
    justify-content: flex-end;
    margin-top: 18px;
  }

  .staff-toast {
    position: fixed;
    bottom: 24px;
    right: 24px;
    padding: 12px 20px;
    border-radius: 12px;
    background: var(--panel);
    border: 1px solid var(--border);
    box-shadow: var(--shadow);
    z-index: 2000;
    font-size: 14px;
    max-width: 360px;
  }
  .staff-toast--error {
    border-color: rgba(231, 76, 60, 0.5);
    color: #e74c3c;
  }
  .staff-toast--success {
    border-color: rgba(46, 204, 113, 0.5);
    color: #2ecc71;
  }

  .staff-empty {
    text-align: center;
    color: var(--muted);
    padding: 32px 16px;
    font-size: 14px;
  }

  .staff-pagination {
    display: flex;
    gap: 8px;
    align-items: center;
    justify-content: center;
    margin-top: 12px;
  }

  .staff-role-badge {
    font-size: 13px;
    font-weight: 600;
    padding: 4px 10px;
    border-radius: 8px;
  }

  .staff-shift-timer {
    font-variant-numeric: tabular-nums;
    font-weight: 600;
  }

  .staff-inline { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }

  @media (max-width: 768px) {
    .staff-grid { grid-template-columns: 1fr; }
    .staff-table { font-size: 13px; }
    .staff-table th, .staff-table td { padding: 8px 6px; }
    .staff-card { padding: 14px; }
  }
`;

// ─── Toast Component ───────────────────────────────────────────────────────────

function useToast() {
  const [toast, setToast] = useState<{
    message: string;
    type: "error" | "success";
  } | null>(null);

  const show = (message: string, type: "error" | "success") => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 4000);
  };

  const el = toast ? (
    <div className={`staff-toast staff-toast--${toast.type}`}>
      {toast.message}
    </div>
  ) : null;

  return { show, el };
}

// ─── Live Timer ────────────────────────────────────────────────────────────────

const LiveTimer: React.FC<{ startedAt: string }> = ({ startedAt }) => {
  const [, setTick] = useState(0);
  React.useEffect(() => {
    const id = setInterval(() => setTick((t) => t + 1), 1000);
    return () => clearInterval(id);
  }, []);
  const elapsed = Math.max(
    0,
    Math.floor((Date.now() - new Date(startedAt).getTime()) / 1000)
  );
  return <span className="staff-shift-timer">{formatDuration(elapsed)}</span>;
};

// ─── Roblox Avatar ────────────────────────────────────────────────────────────

const API_BASE =
  import.meta.env.VITE_API_BASE_URL ??
  import.meta.env.VITE_API_URL ??
  "https://api.netransit.net";

const RobloxAvatar: React.FC<{ robloxUserId: string; size?: number }> = ({
  robloxUserId,
  size = 28,
}) => {
  const [src, setSrc] = useState<string | null>(null);

  useEffect(() => {
    if (!robloxUserId) return;
    let cancelled = false;
    fetch(`${API_BASE}/proxy/avatar/${robloxUserId}`, {
      credentials: "include",
    })
      .then((r) => r.json())
      .then((data) => {
        if (!cancelled) setSrc(data.imageUrl || null);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [robloxUserId]);

  if (!src)
    return (
      <div
        style={{
          width: size,
          height: size,
          borderRadius: "50%",
          background: "var(--border)",
          flexShrink: 0,
        }}
      />
    );
  return (
    <img
      src={src}
      alt=""
      style={{
        width: size,
        height: size,
        borderRadius: "50%",
        objectFit: "cover",
        flexShrink: 0,
      }}
    />
  );
};

// ─── Overview Tab ──────────────────────────────────────────────────────────────

const OverviewTab: React.FC<{
  discordUserId: string | null;
  toast: ReturnType<typeof useToast>;
  navigate: ReturnType<typeof useNavigate>;
}> = ({ discordUserId, toast, navigate }) => {
  const { data: shiftsData, isLoading: shiftsLoading } = useActiveShifts();
  const { data: presenceData, isLoading: presenceLoading } = usePresence();
  const { data: loasData } = useLoas("pending");
  const startShift = useStartShift();
  const endShift = useEndShift();

  const myShift = shiftsData?.shifts.find(
    (s) => s.discordUserId === discordUserId
  );

  const handleStart = () => {
    startShift.mutate(undefined, {
      onSuccess: (res) => {
        if (!res.ok) toast.show(res.error || "Failed to start shift", "error");
        else toast.show("Shift started!", "success");
      },
      onError: (err) => toast.show(err.message, "error"),
    });
  };

  const handleEnd = () => {
    endShift.mutate(undefined, {
      onSuccess: (res) => {
        if (!res.ok) toast.show(res.error || "Failed to end shift", "error");
        else
          toast.show(
            `Shift ended (${formatDuration(res.durationSeconds ?? 0)})`,
            "success"
          );
      },
      onError: (err) => toast.show(err.message, "error"),
    });
  };

  return (
    <div className="staff-grid">
      {/* My Shift */}
      <div className="staff-card">
        <h3>My Shift</h3>
        {myShift ? (
          <div>
            <p style={{ margin: "0 0 8px" }}>
              On shift for <LiveTimer startedAt={myShift.startedAt} />
            </p>
            <button
              className="staff-btn staff-btn--danger"
              onClick={handleEnd}
              disabled={endShift.isPending}
            >
              {endShift.isPending ? "Ending..." : "End Shift"}
            </button>
          </div>
        ) : (
          <div>
            <p style={{ margin: "0 0 8px", color: "var(--muted)" }}>
              Not on shift
            </p>
            <button
              className="staff-btn staff-btn--success"
              onClick={handleStart}
              disabled={startShift.isPending}
            >
              {startShift.isPending ? "Starting..." : "Start Shift"}
            </button>
          </div>
        )}
      </div>

      {/* Quick Stats */}
      <div className="staff-card">
        <h3>Quick Stats</h3>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
          <div className="staff-stat">
            <span className="staff-stat-label">Active Shifts</span>
            <span className="staff-stat-value">
              {shiftsLoading ? "-" : (shiftsData?.shifts.length ?? 0)}
            </span>
          </div>
          <div className="staff-stat">
            <span className="staff-stat-label">In Game</span>
            <span className="staff-stat-value">
              {presenceLoading ? "-" : (presenceData?.inGame.length ?? 0)}
            </span>
          </div>
          <div className="staff-stat">
            <span className="staff-stat-label">Pending LOAs</span>
            <span className="staff-stat-value">
              {loasData?.loas.length ?? 0}
            </span>
          </div>
        </div>
      </div>

      {/* Active Shifts */}
      <div className="staff-card" style={{ gridColumn: "1 / -1" }}>
        <h3>Active Shifts</h3>
        {shiftsLoading ? (
          <p className="staff-empty">Loading...</p>
        ) : !shiftsData?.shifts.length ? (
          <p className="staff-empty">No active shifts</p>
        ) : (
          <table className="staff-table">
            <thead>
              <tr>
                <th>Staff Member</th>
                <th>Duration</th>
                <th>Type</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {shiftsData.shifts.map((s) => (
                <tr key={s.discordUserId}>
                  <td style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    {s.discordAvatarUrl && (
                      <img
                        src={s.discordAvatarUrl}
                        alt=""
                        style={{ width: 28, height: 28, borderRadius: "50%" }}
                      />
                    )}
                    {s.discordDisplayName}
                  </td>
                  <td>
                    <LiveTimer startedAt={s.startedAt} />
                  </td>
                  <td>{s.manual ? "Manual" : "Auto"}</td>
                  <td>
                    <button
                      className="staff-btn"
                      style={{ padding: "4px 10px", fontSize: 12 }}
                      onClick={() => navigate("/")}
                    >
                      View Server
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* In-Game Presence */}
      <div className="staff-card" style={{ gridColumn: "1 / -1" }}>
        <h3>In-Game Presence</h3>
        {presenceLoading ? (
          <p className="staff-empty">Loading...</p>
        ) : !presenceData?.inGame.length ? (
          <p className="staff-empty">No staff in-game</p>
        ) : (
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              gap: 8,
            }}
          >
            {presenceData.inGame.map((p) => (
              <span
                key={p.discordUserId}
                className="staff-badge"
                style={{
                  background: "rgba(46,204,113,0.25)",
                  color: "#2ecc71",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                }}
              >
                {p.discordAvatarUrl && (
                  <img
                    src={p.discordAvatarUrl}
                    alt=""
                    style={{ width: 20, height: 20, borderRadius: "50%" }}
                  />
                )}
                {p.discordDisplayName}
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

// ─── Leaderboard Tab ───────────────────────────────────────────────────────────

const LeaderboardTab: React.FC = () => {
  const { data, isLoading } = useLeaderboard();

  return (
    <div>
      <div className="staff-card">
        <h3>Weekly Shift Leaderboard</h3>

        {isLoading ? (
          <p className="staff-empty">Loading...</p>
        ) : !data?.entries.length ? (
          <p className="staff-empty">No leaderboard data</p>
        ) : (
          <table className="staff-table">
            <thead>
              <tr>
                <th>#</th>
                <th>Name</th>
                <th>Total Time</th>
                <th>Hosted</th>
                <th>Quota</th>
              </tr>
            </thead>
            <tbody>
              {data.entries.map((entry, i) => (
                <tr key={entry.discordUserId}>
                  <td>{i + 1}</td>
                  <td style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    {entry.discordAvatarUrl && (
                      <img
                        src={entry.discordAvatarUrl}
                        alt=""
                        style={{ width: 32, height: 32, borderRadius: "50%" }}
                      />
                    )}
                    <span>{entry.discordDisplayName}</span>
                    {entry.roleLabel && (
                      <span
                        style={{
                          fontSize: 11,
                          padding: "2px 6px",
                          borderRadius: 4,
                          background: getRoleColor(entry.roleLevel) + "25",
                          color: getRoleColor(entry.roleLevel),
                        }}
                      >
                        {entry.roleLabel}
                      </span>
                    )}
                  </td>
                  <td>{formatDuration(entry.totalSeconds)}</td>
                  <td>{entry.hostedShifts}</td>
                  <td>
                    <span
                      style={{
                        color: QUOTA_COLORS[entry.quotaStatus],
                        fontWeight: 600,
                      }}
                    >
                      {QUOTA_ICONS[entry.quotaStatus]}{" "}
                      {entry.quotaStatus.charAt(0).toUpperCase() +
                        entry.quotaStatus.slice(1)}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
};

// ─── Moderations Tab ───────────────────────────────────────────────────────────

const ModerationsTab: React.FC<{
  canEdit: boolean;
  toast: ReturnType<typeof useToast>;
  navigate: ReturnType<typeof useNavigate>;
}> = ({ canEdit, toast, navigate }) => {
  const [search, setSearch] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [punishmentFilter, setPunishmentFilter] = useState("");
  const [page, setPage] = useState(0);
  const { data: livePlayersData } = useLivePlayers();
  const searchSuggestions = useMemo(() => {
    if (search.length < 2 || !livePlayersData?.servers) return [];
    const q = search.toLowerCase();
    return livePlayersData.servers
      .flatMap((s) => s.players)
      .filter(
        (p) =>
          p.username?.toLowerCase().includes(q) ||
          p.displayName?.toLowerCase().includes(q)
      )
      .slice(0, 6);
  }, [search, livePlayersData]);
  const limit = 20;
  const { data, isLoading } = useModerations({
    robloxUser: searchQuery || undefined,
    punishment: punishmentFilter || undefined,
    limit,
    offset: page * limit,
  });
  const [showCreate, setShowCreate] = useState(false);
  const [editingCase, setEditingCase] = useState<number | null>(null);

  const handleSearch = () => {
    const normalizedSearch = search.trim();
    setPage(0);
    setSearch(normalizedSearch);
    setSearchQuery(normalizedSearch);
  };

  return (
    <div>
      <div className="staff-card">
        <div
          style={{
            display: "flex",
            gap: 8,
            marginBottom: 16,
            flexWrap: "wrap",
            alignItems: "flex-start",
          }}
        >
          <div style={{ position: "relative", flex: 1, minWidth: 200 }}>
            <input
              className="staff-input"
              placeholder="Search by Roblox username..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && handleSearch()}
            />
            {searchSuggestions.length > 0 && (
              <div
                style={{
                  position: "absolute",
                  top: "calc(100% + 4px)",
                  left: 0,
                  right: 0,
                  border: "1px solid var(--border)",
                  borderRadius: 8,
                  maxHeight: 220,
                  overflowY: "auto",
                  background: "var(--panel)",
                  boxShadow: "var(--shadow)",
                  zIndex: 20,
                }}
              >
                {searchSuggestions.map((p) => (
                  <button
                    key={p.userId}
                    type="button"
                    onClick={() => {
                      setSearch(p.username);
                      setSearchQuery(p.username);
                      setPage(0);
                    }}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 8,
                      padding: "8px 12px",
                      width: "100%",
                      background: "none",
                      border: "none",
                      borderBottom: "1px solid var(--border)",
                      color: "var(--text)",
                      cursor: "pointer",
                      fontFamily: "inherit",
                      fontSize: 13,
                      textAlign: "left",
                    }}
                  >
                    <RobloxAvatar robloxUserId={String(p.userId)} size={24} />
                    {p.displayName} (@{p.username})
                  </button>
                ))}
              </div>
            )}
          </div>
          <select
            className="staff-select"
            style={{ width: "auto" }}
            value={punishmentFilter}
            onChange={(e) => {
              setPunishmentFilter(e.target.value);
              setPage(0);
            }}
          >
            <option value="">All Punishments</option>
            {PUNISHMENT_OPTIONS.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
          <button className="staff-btn" onClick={handleSearch}>
            Search
          </button>
          <button
            className="staff-btn staff-btn--primary"
            onClick={() => setShowCreate(true)}
          >
            <Shield size={12} style={{ marginRight: 4 }} />
            New Moderation
          </button>
        </div>

        {isLoading ? (
          <p className="staff-empty">Loading...</p>
        ) : !data?.moderations.length ? (
          <p className="staff-empty">No moderations found</p>
        ) : (
          <>
            <div style={{ overflowX: "auto" }}>
              <table className="staff-table">
                <thead>
                  <tr>
                    <th>Case</th>
                    <th>Target</th>
                    <th>Punishment</th>
                    <th>Reason</th>
                    <th>Moderator</th>
                    <th>Date</th>
                    {canEdit && <th></th>}
                  </tr>
                </thead>
                <tbody>
                  {data.moderations.map((m) => (
                    <tr key={m.caseId}>
                      <td>#{m.caseId}</td>
                      <td style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        {m.targetRobloxId && (
                          <RobloxAvatar robloxUserId={m.targetRobloxId} size={28} />
                        )}
                        <a
                          href={`/players/${m.targetRobloxId}`}
                          onClick={(e) => {
                            e.preventDefault();
                            navigate(`/players/${m.targetRobloxId}`);
                          }}
                          style={{ color: "var(--text)", textDecoration: "underline dotted" }}
                        >
                          {m.targetUsername}
                        </a>
                      </td>
                      <td>
                        <span
                          className="staff-badge"
                          style={{ background: "rgba(76,169,255,0.25)", color: "#4ca9ff" }}
                        >
                          {m.punishment}
                        </span>
                      </td>
                      <td
                        style={{
                          maxWidth: 200,
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                        }}
                        title={m.reason}
                      >
                        {m.reason}
                      </td>
                      <td>{m.moderatorName}</td>
                      <td style={{ whiteSpace: "nowrap" }}>
                        {formatDate(m.createdAt)}
                      </td>
                      {canEdit && (
                        <td>
                          <button
                            className="staff-btn"
                            style={{ padding: "4px 10px", fontSize: 12 }}
                            onClick={() => setEditingCase(m.caseId)}
                          >
                            <Shield size={10} style={{ marginRight: 3 }} />
                            Edit
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="staff-pagination">
              <button
                className="staff-btn"
                disabled={page === 0}
                onClick={() => setPage((p) => p - 1)}
              >
                Previous
              </button>
              <span style={{ color: "var(--muted)", fontSize: 13 }}>
                Page {page + 1}
                {data.total
                  ? ` of ${Math.ceil(data.total / limit)}`
                  : ""}
              </span>
              <button
                className="staff-btn"
                disabled={
                  !data.total || (page + 1) * limit >= data.total
                }
                onClick={() => setPage((p) => p + 1)}
              >
                Next
              </button>
            </div>
          </>
        )}
      </div>

      {showCreate && (
        <CreateModerationModal
          onClose={() => setShowCreate(false)}
          toast={toast}
        />
      )}
      {editingCase !== null && (
        <EditModerationModal
          caseId={editingCase}
          existing={data?.moderations.find((m) => m.caseId === editingCase)}
          onClose={() => setEditingCase(null)}
          toast={toast}
        />
      )}
    </div>
  );
};

const CreateModerationModal: React.FC<{
  onClose: () => void;
  toast: ReturnType<typeof useToast>;
}> = ({ onClose, toast }) => {
  const [robloxUser, setRobloxUser] = useState("");
  const [punishment, setPunishment] = useState(PUNISHMENT_OPTIONS[0]);
  const [reason, setReason] = useState("");
  const { data: livePlayersData } = useLivePlayers();
  const suggestions = useMemo(() => {
    if (robloxUser.length < 2 || !livePlayersData?.servers) return [];
    const q = robloxUser.toLowerCase();
    return livePlayersData.servers
      .flatMap((s) => s.players)
      .filter(
        (p) =>
          p.username?.toLowerCase().includes(q) ||
          p.displayName?.toLowerCase().includes(q)
      )
      .slice(0, 8);
  }, [robloxUser, livePlayersData]);
  const [created, setCreated] = useState<{
    caseId: number;
    targetUsername: string;
    targetRobloxId: string | null;
  } | null>(null);
  const create = useCreateModeration();

  const handleSubmit = () => {
    if (!robloxUser.trim() || !reason.trim()) return;
    create.mutate(
      { robloxUser: robloxUser.trim(), punishment, reason: reason.trim() },
      {
        onSuccess: (res) => {
          if (res.ok) {
            setCreated({
              caseId: res.caseId ?? 0,
              targetUsername: res.targetUsername ?? robloxUser.trim(),
              targetRobloxId: res.targetRobloxId ?? null,
            });
          } else {
            toast.show(res.error || "Failed", "error");
          }
        },
        onError: (err) => toast.show(err.message, "error"),
      }
    );
  };

  return (
    <div className="staff-modal-backdrop" onClick={onClose}>
      <div className="staff-modal" onClick={(e) => e.stopPropagation()}>
        {created ? (
          <>
            <h2>Moderation Created</h2>
            <div style={{ textAlign: "center", padding: "12px 0" }}>
              {created.targetRobloxId && (
                <div style={{ marginBottom: 12, display: "inline-block" }}>
                  <RobloxAvatar robloxUserId={created.targetRobloxId} size={80} />
                </div>
              )}
              <p style={{ margin: "0 0 4px", fontWeight: 600, fontSize: 18 }}>
                {created.targetUsername}
              </p>
              <p style={{ margin: "0 0 8px", color: "var(--muted)", fontSize: 13 }}>
                Case #{created.caseId}
              </p>
              <span
                className="staff-badge"
                style={{ background: "rgba(76,169,255,0.25)", color: "#4ca9ff" }}
              >
                {punishment}
              </span>
              <p style={{ margin: "12px 0 0", fontSize: 14, color: "var(--muted)" }}>
                {reason}
              </p>
            </div>
            <div className="staff-modal-actions">
              <button className="staff-btn staff-btn--primary" onClick={onClose}>
                Done
              </button>
            </div>
          </>
        ) : (
          <>
            <h2>New Moderation</h2>
            <div className="staff-modal-field">
              <label>Roblox Username</label>
              <input
                className="staff-input"
                value={robloxUser}
                onChange={(e) => setRobloxUser(e.target.value)}
                placeholder="Enter username"
              />
              {suggestions.length > 0 && (
                <div
                  style={{
                    border: "1px solid var(--border)",
                    borderRadius: 8,
                    maxHeight: 200,
                    overflowY: "auto",
                    marginTop: 4,
                  }}
                >
                  {suggestions.map((p) => (
                    <button
                      key={p.userId}
                      type="button"
                      onClick={() => setRobloxUser(p.username)}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 8,
                        padding: "8px 12px",
                        width: "100%",
                        background: "none",
                        border: "none",
                        borderBottom: "1px solid var(--border)",
                        color: "var(--text)",
                        cursor: "pointer",
                        fontFamily: "inherit",
                        fontSize: 13,
                        textAlign: "left",
                      }}
                    >
                      <RobloxAvatar
                        robloxUserId={String(p.userId)}
                        size={24}
                      />
                      {p.displayName} (@{p.username})
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div className="staff-modal-field">
              <label>Punishment</label>
              <select
                className="staff-select"
                value={punishment}
                onChange={(e) => setPunishment(e.target.value)}
              >
                {PUNISHMENT_OPTIONS.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>
            <div className="staff-modal-field">
              <label>Reason</label>
              <textarea
                className="staff-textarea"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Describe the reason..."
              />
            </div>
            <div className="staff-modal-actions">
              <button className="staff-btn" onClick={onClose}>
                Cancel
              </button>
              <button
                className="staff-btn staff-btn--primary"
                onClick={handleSubmit}
                disabled={
                  create.isPending || !robloxUser.trim() || !reason.trim()
                }
              >
                {create.isPending ? "Creating..." : "Create"}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
};

const EditModerationModal: React.FC<{
  caseId: number;
  existing?: { punishment: string; reason: string };
  onClose: () => void;
  toast: ReturnType<typeof useToast>;
}> = ({ caseId, existing, onClose, toast }) => {
  const [punishment, setPunishment] = useState(
    existing?.punishment || PUNISHMENT_OPTIONS[0]
  );
  const [reason, setReason] = useState(existing?.reason || "");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const edit = useEditModeration();
  const deleteMod = useDeleteModeration();

  const handleSubmit = () => {
    if (!reason.trim()) return;
    edit.mutate(
      { caseId, data: { punishment, reason: reason.trim() } },
      {
        onSuccess: () => {
          toast.show(`Case #${caseId} updated`, "success");
          onClose();
        },
        onError: (err) => toast.show(err.message, "error"),
      }
    );
  };

  return (
    <div className="staff-modal-backdrop" onClick={onClose}>
      <div className="staff-modal" onClick={(e) => e.stopPropagation()}>
        <h2>Edit Case #{caseId}</h2>
        <div className="staff-modal-field">
          <label>Punishment</label>
          <select
            className="staff-select"
            value={punishment}
            onChange={(e) => setPunishment(e.target.value)}
          >
            {PUNISHMENT_OPTIONS.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
        </div>
        <div className="staff-modal-field">
          <label>Reason</label>
          <textarea
            className="staff-textarea"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
        </div>
        <div
          className="staff-modal-actions"
          style={{ justifyContent: "space-between" }}
        >
          <div>
            {!confirmDelete ? (
              <button
                className="staff-btn staff-btn--danger"
                onClick={() => setConfirmDelete(true)}
              >
                <Shield size={10} style={{ marginRight: 3 }} /> Remove
              </button>
            ) : (
              <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                <span style={{ fontSize: 12, color: "#e74c3c" }}>
                  Are you sure you want to permanently delete Case #{caseId}?
                </span>
                <button
                  className="staff-btn staff-btn--danger"
                  style={{ padding: "4px 10px", fontSize: 12 }}
                  onClick={() => {
                    deleteMod.mutate(caseId, {
                      onSuccess: () => {
                        toast.show(`Case #${caseId} deleted`, "success");
                        onClose();
                      },
                      onError: (err) => toast.show(err.message, "error"),
                    });
                  }}
                  disabled={deleteMod.isPending}
                >
                  Yes, Delete
                </button>
                <button
                  className="staff-btn"
                  style={{ padding: "4px 10px", fontSize: 12 }}
                  onClick={() => setConfirmDelete(false)}
                >
                  No
                </button>
              </div>
            )}
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <button className="staff-btn" onClick={onClose}>
              Cancel
            </button>
            <button
              className="staff-btn staff-btn--primary"
              onClick={handleSubmit}
              disabled={edit.isPending || deleteMod.isPending || !reason.trim()}
            >
              {edit.isPending ? "Saving..." : "Save"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

// ─── LOA Tab ───────────────────────────────────────────────────────────────────

const LOATab: React.FC<{
  canDecide: boolean;
  canEnd: boolean;
  discordUserId: string | null;
  toast: ReturnType<typeof useToast>;
}> = ({ canDecide, canEnd, discordUserId, toast }) => {
  const [statusFilter, setStatusFilter] = useState<string>("active");
  const { data, isLoading } = useLoas(statusFilter || undefined);

  const myActiveLoa = data?.loas.find(
    (l) =>
      l.discordUserId === discordUserId &&
      (l.status === "approved" || l.status === "pending")
  );
  const [showRequest, setShowRequest] = useState(false);
  const decideLoa = useDecideLoa();
  const endLoaEarly = useEndLoaEarly();

  const handleDecide = (id: number, decision: string) => {
    decideLoa.mutate(
      { id, decision },
      {
        onSuccess: () =>
          toast.show(
            `LOA ${decision === "approved" ? "approved" : "denied"}`,
            "success"
          ),
        onError: (err) => toast.show(err.message, "error"),
      }
    );
  };

  const handleEnd = (id: number) => {
    endLoaEarly.mutate(id, {
      onSuccess: () => toast.show("LOA ended early", "success"),
      onError: (err) => toast.show(err.message, "error"),
    });
  };

  return (
    <div>
      <div className="staff-card">
        <div
          style={{
            display: "flex",
            gap: 8,
            marginBottom: 16,
            flexWrap: "wrap",
            alignItems: "center",
          }}
        >
          {myActiveLoa && (
            <span
              className="staff-badge"
              style={{
                background: `${LOA_STATUS_COLORS[myActiveLoa.status]}30`,
                color: LOA_STATUS_COLORS[myActiveLoa.status],
              }}
            >
              You are on LOA ({myActiveLoa.status})
            </span>
          )}
          <select
            className="staff-select"
            style={{ width: "auto" }}
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
          >
            <option value="active">Active</option>
            <option value="">All Statuses</option>
            <option value="pending">Pending</option>
            <option value="approved">Approved</option>
            <option value="denied">Denied</option>
            <option value="ended">Ended</option>
          </select>
          <button
            className="staff-btn staff-btn--primary"
            onClick={() => setShowRequest(true)}
          >
            Request LOA
          </button>
        </div>

        {isLoading ? (
          <p className="staff-empty">Loading...</p>
        ) : !data?.loas.length ? (
          <p className="staff-empty">No LOAs found</p>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table className="staff-table">
              <thead>
                <tr>
                  <th>Staff Member</th>
                  <th>Reason</th>
                  <th>Start</th>
                  <th>End</th>
                  <th>Status</th>
                  {(canDecide || canEnd) && <th>Actions</th>}
                </tr>
              </thead>
              <tbody>
                {data.loas.map((loa) => (
                  <tr key={loa.id}>
                    <td style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      {loa.discordAvatarUrl && (
                        <img
                          src={loa.discordAvatarUrl}
                          alt=""
                          style={{ width: 28, height: 28, borderRadius: "50%" }}
                        />
                      )}
                      {loa.discordDisplayName}
                    </td>
                    <td
                      style={{
                        maxWidth: 200,
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                      }}
                      title={loa.reason}
                    >
                      {loa.reason}
                    </td>
                    <td style={{ whiteSpace: "nowrap" }}>{formatShortDate(loa.startDate)}</td>
                    <td style={{ whiteSpace: "nowrap" }}>{formatShortDate(loa.endDate)}</td>
                    <td>
                      <span
                        className="staff-badge"
                        style={{
                          background: `${LOA_STATUS_COLORS[loa.status]}30`,
                          color: LOA_STATUS_COLORS[loa.status],
                        }}
                      >
                        {loa.status.charAt(0).toUpperCase() +
                          loa.status.slice(1)}
                      </span>
                    </td>
                    {(canDecide || canEnd) && (
                      <td>
                        <div className="staff-inline">
                          {canDecide && loa.status === "pending" && (
                            <>
                              <button
                                className="staff-btn staff-btn--success"
                                style={{ padding: "4px 10px", fontSize: 12 }}
                                onClick={() =>
                                  handleDecide(loa.id, "approved")
                                }
                                disabled={decideLoa.isPending}
                              >
                                <Shield size={12} style={{ marginRight: 4 }} />
                                Approve
                              </button>
                              <button
                                className="staff-btn staff-btn--danger"
                                style={{ padding: "4px 10px", fontSize: 12 }}
                                onClick={() =>
                                  handleDecide(loa.id, "denied")
                                }
                                disabled={decideLoa.isPending}
                              >
                                <Shield size={12} style={{ marginRight: 4 }} />
                                Deny
                              </button>
                            </>
                          )}
                          {canEnd && loa.status === "approved" && (
                            <button
                              className="staff-btn staff-btn--danger"
                              style={{ padding: "4px 10px", fontSize: 12 }}
                              onClick={() => handleEnd(loa.id)}
                              disabled={endLoaEarly.isPending}
                            >
                              <Shield size={12} style={{ marginRight: 4 }} />
                              End Early
                            </button>
                          )}
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {showRequest && (
        <RequestLOAModal
          onClose={() => setShowRequest(false)}
          toast={toast}
        />
      )}
    </div>
  );
};

const RequestLOAModal: React.FC<{
  onClose: () => void;
  toast: ReturnType<typeof useToast>;
}> = ({ onClose, toast }) => {
  const [days, setDays] = useState(1);
  const [reason, setReason] = useState("");
  const request = useRequestLoa();

  const handleSubmit = () => {
    if (!reason.trim() || days < 1) return;
    request.mutate(
      { days, reason: reason.trim() },
      {
        onSuccess: () => {
          toast.show("LOA requested", "success");
          onClose();
        },
        onError: (err) => toast.show(err.message, "error"),
      }
    );
  };

  return (
    <div className="staff-modal-backdrop" onClick={onClose}>
      <div className="staff-modal" onClick={(e) => e.stopPropagation()}>
        <h2>Request Leave of Absence</h2>
        <div className="staff-modal-field">
          <label>Duration (days)</label>
          <input
            type="number"
            className="staff-input"
            min={1}
            max={90}
            value={days}
            onChange={(e) => setDays(Number(e.target.value))}
          />
        </div>
        <div className="staff-modal-field">
          <label>Reason</label>
          <textarea
            className="staff-textarea"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Why do you need this LOA?"
          />
        </div>
        <div className="staff-modal-actions">
          <button className="staff-btn" onClick={onClose}>
            Cancel
          </button>
          <button
            className="staff-btn staff-btn--primary"
            onClick={handleSubmit}
            disabled={request.isPending || !reason.trim() || days < 1}
          >
            {request.isPending ? "Submitting..." : "Submit"}
          </button>
        </div>
      </div>
    </div>
  );
};

// ─── Strikes Tab ───────────────────────────────────────────────────────────────

const STRIKE_COUNT_COLORS: Record<number, string> = {
  0: "#2ecc71",
  1: "#f39c12",
  2: "#e67e22",
  3: "#e74c3c",
};

const StrikesTab: React.FC<{
  canIssue: boolean;
  toast: ReturnType<typeof useToast>;
}> = ({ canIssue, toast }) => {
  const { data, isLoading } = useStrikes();
  const removeStrike = useRemoveStrike();
  const [showIssue, setShowIssue] = useState(false);

  const entries = useMemo(() => {
    if (!data?.strikes) return [];
    return Object.entries(data.strikes).map(([userId, user]) => ({
      userId,
      ...user,
    }));
  }, [data]);

  const handleRemove = (userId: string) => {
    removeStrike.mutate(userId, {
      onSuccess: () => toast.show("Strike removed", "success"),
      onError: (err) => toast.show(err.message, "error"),
    });
  };

  return (
    <div>
      {/* Supervisor summary grid */}
      <div className="staff-card">
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            marginBottom: 12,
          }}
        >
          <h3 style={{ margin: 0 }}>Supervisor Overview</h3>
          {canIssue && (
            <button
              className="staff-btn staff-btn--primary"
              onClick={() => setShowIssue(true)}
            >
              <Shield size={14} style={{ marginRight: 4 }} />
              Issue Strike
            </button>
          )}
        </div>

        {isLoading ? (
          <p className="staff-empty">Loading...</p>
        ) : !data?.supervisors?.length ? (
          <p className="staff-empty">No supervisors found</p>
        ) : (
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fill, minmax(200px, 1fr))",
              gap: 10,
            }}
          >
            {data.supervisors.map((sup) => {
              const count = sup.totalStrikes ?? 0;
              const color = STRIKE_COUNT_COLORS[Math.min(count, 3)] ?? "#e74c3c";
              return (
                <div
                  key={sup.discordUserId}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 10,
                    padding: "10px 12px",
                    borderRadius: 10,
                    border: "1px solid var(--border)",
                    background: "rgba(255,255,255,0.02)",
                  }}
                >
                  {sup.discordAvatarUrl ? (
                    <img
                      src={sup.discordAvatarUrl}
                      alt=""
                      style={{ width: 32, height: 32, borderRadius: "50%", flexShrink: 0 }}
                    />
                  ) : (
                    <div
                      style={{
                        width: 32,
                        height: 32,
                        borderRadius: "50%",
                        background: "rgba(255,255,255,0.1)",
                        flexShrink: 0,
                      }}
                    />
                  )}
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div
                      style={{
                        fontSize: 14,
                        fontWeight: 500,
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {sup.discordDisplayName}
                    </div>
                  </div>
                  <span
                    className="staff-badge"
                    style={{
                      background: `${color}30`,
                      color,
                      flexShrink: 0,
                    }}
                  >
                    {count}/3
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Detailed strike table */}
      {entries.length > 0 && (
        <div className="staff-card">
          <h3>Strike Details</h3>
          <div style={{ overflowX: "auto" }}>
            <table className="staff-table">
              <thead>
                <tr>
                  <th>Staff Member</th>
                  <th>Strike #</th>
                  <th>Reason</th>
                  <th>Date</th>
                  {canIssue && <th></th>}
                </tr>
              </thead>
              <tbody>
                {entries.flatMap((user) =>
                  user.strikes.map((strike) => (
                    <tr key={`${user.userId}-${strike.strikeNumber}`}>
                      <td style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        {user.discordAvatarUrl && (
                          <img
                            src={user.discordAvatarUrl}
                            alt=""
                            style={{ width: 28, height: 28, borderRadius: "50%" }}
                          />
                        )}
                        {user.discordDisplayName}
                      </td>
                      <td>
                        <span
                          className="staff-badge"
                          style={{
                            background:
                              strike.strikeNumber >= 3
                                ? "rgba(231,76,60,0.25)"
                                : strike.strikeNumber >= 2
                                  ? "rgba(243,156,18,0.25)"
                                  : "rgba(76,169,255,0.25)",
                            color:
                              strike.strikeNumber >= 3
                                ? "#e74c3c"
                                : strike.strikeNumber >= 2
                                  ? "#f39c12"
                                  : "#4ca9ff",
                          }}
                        >
                          {strike.strikeNumber}/3
                        </span>
                      </td>
                      <td
                        style={{
                          maxWidth: 200,
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                        }}
                        title={strike.reason}
                      >
                        {strike.reason}
                      </td>
                      <td style={{ whiteSpace: "nowrap" }}>
                        {formatDate(strike.createdAt)}
                      </td>
                      {canIssue && (
                        <td>
                          <button
                            className="staff-btn staff-btn--danger"
                            style={{ padding: "4px 10px", fontSize: 12 }}
                            onClick={() => handleRemove(user.userId)}
                            disabled={removeStrike.isPending}
                          >
                            <Shield size={12} style={{ marginRight: 4 }} />
                            Remove
                          </button>
                        </td>
                      )}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {showIssue && (
        <IssueStrikeModal
          onClose={() => setShowIssue(false)}
          toast={toast}
        />
      )}
    </div>
  );
};

const IssueStrikeModal: React.FC<{
  onClose: () => void;
  toast: ReturnType<typeof useToast>;
}> = ({ onClose, toast }) => {
  const [discordUserId, setDiscordUserId] = useState("");
  const [reason, setReason] = useState("");
  const issue = useIssueStrike();

  const handleSubmit = () => {
    if (!discordUserId.trim() || !reason.trim()) return;
    issue.mutate(
      { discordUserId: discordUserId.trim(), reason: reason.trim() },
      {
        onSuccess: () => {
          toast.show("Strike issued", "success");
          onClose();
        },
        onError: (err) => toast.show(err.message, "error"),
      }
    );
  };

  return (
    <div className="staff-modal-backdrop" onClick={onClose}>
      <div className="staff-modal" onClick={(e) => e.stopPropagation()}>
        <h2>Issue Strike</h2>
        <div className="staff-modal-field">
          <label>Discord User ID</label>
          <input
            className="staff-input"
            value={discordUserId}
            onChange={(e) => setDiscordUserId(e.target.value)}
            placeholder="Enter Discord user ID"
          />
        </div>
        <div className="staff-modal-field">
          <label>Reason</label>
          <textarea
            className="staff-textarea"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Reason for the strike..."
          />
        </div>
        <div className="staff-modal-actions">
          <button className="staff-btn" onClick={onClose}>
            Cancel
          </button>
          <button
            className="staff-btn staff-btn--danger"
            onClick={handleSubmit}
            disabled={
              issue.isPending ||
              !discordUserId.trim() ||
              !reason.trim()
            }
          >
            {issue.isPending ? "Issuing..." : "Issue Strike"}
          </button>
        </div>
      </div>
    </div>
  );
};

// ─── Shifts Tab ─────────────────────────────────────────────────────────────

const SHIFT_STATUS_COLORS: Record<string, string> = {
  upcoming: "#4ca9ff",
  active: "#2ecc71",
  past: "#95a5a6",
  canceled: "#e74c3c",
};

function formatRelativeTime(iso: string): string {
  const diff = new Date(iso).getTime() - Date.now();
  const absDiff = Math.abs(diff);
  const minutes = Math.floor(absDiff / 60000);
  const hours = Math.floor(minutes / 60);
  const days = Math.floor(hours / 24);

  if (diff > 0) {
    if (days > 0) return `in ${days}d ${hours % 24}h`;
    if (hours > 0) return `in ${hours}h ${minutes % 60}m`;
    return `in ${minutes}m`;
  }
  if (days > 0) return `${days}d ago`;
  if (hours > 0) return `${hours}h ago`;
  return `${minutes}m ago`;
}

const ShiftsTab: React.FC<{
  discordUserId: string | null;
  isLeadSupervisor: boolean;
  toast: ReturnType<typeof useToast>;
}> = ({ discordUserId, isLeadSupervisor, toast }) => {
  const { data: upcomingData, isLoading: upcomingLoading } =
    useScheduledShifts("upcoming");
  const { data: activeData } = useScheduledShifts("active");
  const [showPast, setShowPast] = useState(false);
  const { data: pastData } = useScheduledShifts(showPast ? "past" : undefined);
  const [showCreate, setShowCreate] = useState(false);
  const [cancelTarget, setCancelTarget] = useState<string | null>(null);
  const [delayTarget, setDelayTarget] = useState<string | null>(null);
  const stopShift = useStopScheduledShift();

  const allUpcoming = useMemo(() => {
    const active = activeData?.shifts ?? [];
    const upcoming = upcomingData?.shifts ?? [];
    return [...active, ...upcoming];
  }, [activeData, upcomingData]);

  const handleStop = (messageId: string) => {
    stopShift.mutate(messageId, {
      onSuccess: () => toast.show("Shift stopped", "success"),
      onError: (err) => toast.show(err.message, "error"),
    });
  };

  const canManage = (hostId: string) =>
    hostId === discordUserId || isLeadSupervisor;

  return (
    <div>
      <div className="staff-card">
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            marginBottom: 12,
          }}
        >
          <h3 style={{ margin: 0 }}>Upcoming & Active Shifts</h3>
          <button
            className="staff-btn staff-btn--primary"
            onClick={() => setShowCreate(true)}
          >
            <Shield size={14} style={{ marginRight: 4 }} />
            Schedule Shift
          </button>
        </div>

        {upcomingLoading ? (
          <p className="staff-empty">Loading...</p>
        ) : !allUpcoming.length ? (
          <p className="staff-empty">No upcoming shifts</p>
        ) : (
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fill, minmax(300px, 1fr))",
              gap: 12,
            }}
          >
            {allUpcoming.map((shift) => {
              const statusColor =
                SHIFT_STATUS_COLORS[
                  shift.delayed ? "canceled" : shift.status
                ] ?? "#95a5a6";
              return (
                <div
                  key={shift.messageId}
                  style={{
                    padding: 16,
                    borderRadius: 12,
                    border: "1px solid var(--border)",
                    background: "rgba(255,255,255,0.02)",
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 10,
                      marginBottom: 10,
                    }}
                  >
                    {shift.hostAvatarUrl ? (
                      <img
                        src={shift.hostAvatarUrl}
                        alt=""
                        style={{
                          width: 36,
                          height: 36,
                          borderRadius: "50%",
                          flexShrink: 0,
                        }}
                      />
                    ) : (
                      <div
                        style={{
                          width: 36,
                          height: 36,
                          borderRadius: "50%",
                          background: "var(--border)",
                          flexShrink: 0,
                        }}
                      />
                    )}
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontWeight: 600, fontSize: 15 }}>
                        {shift.hostDisplayName}
                      </div>
                      <div
                        style={{
                          fontSize: 12,
                          color: "var(--muted)",
                        }}
                      >
                        {formatRelativeTime(shift.scheduledTime)}
                      </div>
                    </div>
                    <span
                      className="staff-badge"
                      style={{
                        background: `${statusColor}30`,
                        color: statusColor,
                      }}
                    >
                      {shift.delayed
                        ? "Delayed"
                        : shift.status.charAt(0).toUpperCase() +
                          shift.status.slice(1)}
                    </span>
                  </div>

                  <div
                    style={{
                      fontSize: 13,
                      color: "var(--muted)",
                      marginBottom: 8,
                    }}
                  >
                    <div>
                      {new Date(shift.scheduledTime).toLocaleString()}
                    </div>
                    <div>
                      {shift.attendeeCount} attendee
                      {shift.attendeeCount !== 1 ? "s" : ""}
                    </div>
                  </div>

                  {canManage(shift.hostDiscordId) &&
                    !shift.canceled &&
                    shift.status !== "past" && (
                      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                        {shift.status === "active" && (
                          <button
                            className="staff-btn staff-btn--danger"
                            style={{ padding: "4px 10px", fontSize: 12 }}
                            onClick={() => handleStop(shift.messageId)}
                            disabled={stopShift.isPending}
                          >
                            <Shield size={12} style={{ marginRight: 4 }} />
                            Stop
                          </button>
                        )}
                        {shift.status === "upcoming" && (
                          <>
                            <button
                              className="staff-btn"
                              style={{ padding: "4px 10px", fontSize: 12 }}
                              onClick={() =>
                                setDelayTarget(shift.messageId)
                              }
                            >
                              <Shield size={12} style={{ marginRight: 4 }} />
                              Delay
                            </button>
                            <button
                              className="staff-btn staff-btn--danger"
                              style={{ padding: "4px 10px", fontSize: 12 }}
                              onClick={() =>
                                setCancelTarget(shift.messageId)
                              }
                            >
                              <Shield size={12} style={{ marginRight: 4 }} />
                              Cancel
                            </button>
                          </>
                        )}
                      </div>
                    )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Past shifts toggle */}
      <div className="staff-card">
        <button
          className="staff-btn"
          onClick={() => setShowPast((v) => !v)}
          style={{ marginBottom: showPast ? 12 : 0 }}
        >
          {showPast ? "Hide Past Shifts" : "Show Past Shifts"}
        </button>
        {showPast && pastData?.shifts && (
          <>
            {!pastData.shifts.length ? (
              <p className="staff-empty">No past shifts</p>
            ) : (
              <table className="staff-table">
                <thead>
                  <tr>
                    <th>Host</th>
                    <th>Time</th>
                    <th>Attendees</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {pastData.shifts.map((shift) => (
                    <tr key={shift.messageId}>
                      <td
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 8,
                        }}
                      >
                        {shift.hostAvatarUrl && (
                          <img
                            src={shift.hostAvatarUrl}
                            alt=""
                            style={{
                              width: 24,
                              height: 24,
                              borderRadius: "50%",
                            }}
                          />
                        )}
                        {shift.hostDisplayName}
                      </td>
                      <td style={{ whiteSpace: "nowrap" }}>
                        {formatDate(shift.scheduledTime)}
                      </td>
                      <td>{shift.attendeeCount}</td>
                      <td>
                        <span
                          className="staff-badge"
                          style={{
                            background: `${SHIFT_STATUS_COLORS[shift.canceled ? "canceled" : shift.status] ?? "#95a5a6"}30`,
                            color:
                              SHIFT_STATUS_COLORS[
                                shift.canceled ? "canceled" : shift.status
                              ] ?? "#95a5a6",
                          }}
                        >
                          {shift.canceled
                            ? "Canceled"
                            : shift.status.charAt(0).toUpperCase() +
                              shift.status.slice(1)}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </>
        )}
      </div>

      {showCreate && (
        <CreateShiftModal
          onClose={() => setShowCreate(false)}
          toast={toast}
        />
      )}
      {cancelTarget && (
        <CancelShiftModal
          messageId={cancelTarget}
          onClose={() => setCancelTarget(null)}
          toast={toast}
        />
      )}
      {delayTarget && (
        <DelayShiftModal
          messageId={delayTarget}
          onClose={() => setDelayTarget(null)}
          toast={toast}
        />
      )}
    </div>
  );
};

const CreateShiftModal: React.FC<{
  onClose: () => void;
  toast: ReturnType<typeof useToast>;
}> = ({ onClose, toast }) => {
  const [game, setGame] = useState<"MBTA" | "WRTA">("MBTA");
  const [time, setTime] = useState("");
  const [routes, setRoutes] = useState("");
  const [busesOnDuty, setBusesOnDuty] = useState("");
  const [notes, setNotes] = useState("");
  const create = useCreateScheduledShift();

  const handleSubmit = () => {
    if (!time.trim() || !routes.trim() || !busesOnDuty.trim()) return;
    create.mutate(
      {
        game,
        time: time.trim(),
        routes: routes.trim(),
        busesOnDuty: busesOnDuty.trim(),
        notes: notes.trim() || undefined,
      },
      {
        onSuccess: () => {
          toast.show("Shift scheduled", "success");
          onClose();
        },
        onError: (err) => toast.show(err.message, "error"),
      }
    );
  };

  return (
    <div className="staff-modal-backdrop" onClick={onClose}>
      <div className="staff-modal" onClick={(e) => e.stopPropagation()}>
        <h2>Schedule Shift</h2>
        <div className="staff-modal-field">
          <label>Game</label>
          <select
            className="staff-select"
            value={game}
            onChange={(e) => setGame(e.target.value as "MBTA" | "WRTA")}
          >
            <option value="MBTA">MBTA</option>
            <option value="WRTA">WRTA</option>
          </select>
        </div>
        <div className="staff-modal-field">
          <label>Time</label>
          <input
            className="staff-input"
            value={time}
            onChange={(e) => setTime(e.target.value)}
            placeholder="e.g. today 4:00 PM"
          />
        </div>
        <div className="staff-modal-field">
          <label>Routes</label>
          <input
            className="staff-input"
            value={routes}
            onChange={(e) => setRoutes(e.target.value)}
            placeholder="e.g. 1, 57, 66"
          />
        </div>
        <div className="staff-modal-field">
          <label>Buses on Duty</label>
          <input
            className="staff-input"
            value={busesOnDuty}
            onChange={(e) => setBusesOnDuty(e.target.value)}
            placeholder="e.g. 3"
          />
        </div>
        <div className="staff-modal-field">
          <label>Notes (optional)</label>
          <textarea
            className="staff-textarea"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Additional notes..."
          />
        </div>
        <div className="staff-modal-actions">
          <button className="staff-btn" onClick={onClose}>
            Cancel
          </button>
          <button
            className="staff-btn staff-btn--primary"
            onClick={handleSubmit}
            disabled={
              create.isPending ||
              !time.trim() ||
              !routes.trim() ||
              !busesOnDuty.trim()
            }
          >
            {create.isPending ? "Scheduling..." : "Schedule"}
          </button>
        </div>
      </div>
    </div>
  );
};

const CancelShiftModal: React.FC<{
  messageId: string;
  onClose: () => void;
  toast: ReturnType<typeof useToast>;
}> = ({ messageId, onClose, toast }) => {
  const [notes, setNotes] = useState("");
  const cancel = useCancelScheduledShift();

  const handleSubmit = () => {
    cancel.mutate(
      { messageId, notes: notes.trim() || undefined },
      {
        onSuccess: () => {
          toast.show("Shift canceled", "success");
          onClose();
        },
        onError: (err) => toast.show(err.message, "error"),
      }
    );
  };

  return (
    <div className="staff-modal-backdrop" onClick={onClose}>
      <div className="staff-modal" onClick={(e) => e.stopPropagation()}>
        <h2>Cancel Shift</h2>
        <div className="staff-modal-field">
          <label>Notes (optional)</label>
          <textarea
            className="staff-textarea"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Reason for cancellation..."
          />
        </div>
        <div className="staff-modal-actions">
          <button className="staff-btn" onClick={onClose}>
            Back
          </button>
          <button
            className="staff-btn staff-btn--danger"
            onClick={handleSubmit}
            disabled={cancel.isPending}
          >
            {cancel.isPending ? "Canceling..." : "Confirm Cancel"}
          </button>
        </div>
      </div>
    </div>
  );
};

const DelayShiftModal: React.FC<{
  messageId: string;
  onClose: () => void;
  toast: ReturnType<typeof useToast>;
}> = ({ messageId, onClose, toast }) => {
  const [newTime, setNewTime] = useState("");
  const [notes, setNotes] = useState("");
  const delay = useDelayScheduledShift();

  const handleSubmit = () => {
    if (!newTime.trim()) return;
    delay.mutate(
      { messageId, newTime: newTime.trim(), notes: notes.trim() || undefined },
      {
        onSuccess: () => {
          toast.show("Shift delayed", "success");
          onClose();
        },
        onError: (err) => toast.show(err.message, "error"),
      }
    );
  };

  return (
    <div className="staff-modal-backdrop" onClick={onClose}>
      <div className="staff-modal" onClick={(e) => e.stopPropagation()}>
        <h2>Delay Shift</h2>
        <div className="staff-modal-field">
          <label>New Time</label>
          <input
            className="staff-input"
            value={newTime}
            onChange={(e) => setNewTime(e.target.value)}
            placeholder="e.g. today 5:00 PM"
          />
        </div>
        <div className="staff-modal-field">
          <label>Notes (optional)</label>
          <textarea
            className="staff-textarea"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Reason for delay..."
          />
        </div>
        <div className="staff-modal-actions">
          <button className="staff-btn" onClick={onClose}>
            Back
          </button>
          <button
            className="staff-btn staff-btn--primary"
            onClick={handleSubmit}
            disabled={delay.isPending || !newTime.trim()}
          >
            {delay.isPending ? "Delaying..." : "Confirm Delay"}
          </button>
        </div>
      </div>
    </div>
  );
};

// ─── My Stats Tab ──────────────────────────────────────────────────────────────

const MyStatsTab: React.FC<{ discordUserId: string | null; isSeniorSupervisor: boolean }> = ({
  discordUserId,
  isSeniorSupervisor,
}) => {
  const [targetId, setTargetId] = useState<string | null>(discordUserId);
  const { data, isLoading, error } = useModStats(targetId);
  const { data: supervisorsData } = useSupervisors();

  return (
    <div>
      <div className="staff-card">
        <div
          style={{
            display: "flex",
            gap: 8,
            marginBottom: 16,
            flexWrap: "wrap",
            alignItems: "center",
          }}
        >
          {isSeniorSupervisor && supervisorsData?.supervisors?.length ? (
            <select
              className="staff-select"
              style={{ flex: 1, minWidth: 200 }}
              value={targetId ?? ""}
              onChange={(e) => setTargetId(e.target.value || discordUserId)}
            >
              {discordUserId && (
                <option value={discordUserId}>My Stats</option>
              )}
              {supervisorsData.supervisors
                .filter((s) => s.discordUserId !== discordUserId)
                .map((s) => (
                  <option key={s.discordUserId} value={s.discordUserId}>
                    {s.discordDisplayName} ({s.roleLabel})
                  </option>
                ))}
            </select>
          ) : null}
          {discordUserId && targetId !== discordUserId && (
            <button
              className="staff-btn"
              onClick={() => setTargetId(discordUserId)}
            >
              Back to My Stats
            </button>
          )}
        </div>

        {isLoading ? (
          <p className="staff-empty">Loading...</p>
        ) : error ? (
          <p className="staff-empty" style={{ color: "#e74c3c" }}>
            {error.message}
          </p>
        ) : !data ? (
          <p className="staff-empty">No stats available</p>
        ) : (
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
              gap: 16,
            }}
          >
            <div className="staff-stat">
              <span className="staff-stat-label">Total Moderations</span>
              <span className="staff-stat-value">{data.totalModerations ?? 0}</span>
            </div>
            <div className="staff-stat">
              <span className="staff-stat-label">Individuals Moderated</span>
              <span className="staff-stat-value">
                {data.moderatedIndividuals ?? 0}
              </span>
            </div>
            <div className="staff-stat">
              <span className="staff-stat-label">Shifts Completed</span>
              <span className="staff-stat-value">{data.shiftCount ?? 0}</span>
            </div>
            <div className="staff-stat">
              <span className="staff-stat-label">Total Shift Time</span>
              <span className="staff-stat-value">
                {formatDuration(data.shiftTotalSeconds ?? 0)}
              </span>
            </div>
            <div className="staff-stat">
              <span className="staff-stat-label">Average Shift</span>
              <span className="staff-stat-value">
                {formatDuration(data.shiftAvgSeconds ?? 0)}
              </span>
            </div>
            <div className="staff-stat">
              <span className="staff-stat-label">Hosted Shifts</span>
              <span className="staff-stat-value">{data.hostedShifts ?? 0}</span>
            </div>
            <div className="staff-stat">
              <span className="staff-stat-label">LOAs Accepted</span>
              <span className="staff-stat-value">{data.loaAccepted ?? 0}</span>
            </div>
            <div className="staff-stat">
              <span className="staff-stat-label">LOAs Denied</span>
              <span className="staff-stat-value">{data.loaDenied ?? 0}</span>
            </div>
            <div className="staff-stat">
              <span className="staff-stat-label">LOAs Pending</span>
              <span className="staff-stat-value">{data.loaPending ?? 0}</span>
            </div>
            <div className="staff-stat">
              <span className="staff-stat-label">Total LOA Duration</span>
              <span className="staff-stat-value">
                {formatDuration(data.loaDurationSeconds ?? 0)}
              </span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

// ─── Main Page ─────────────────────────────────────────────────────────────────

const ROLE_LABELS: Record<string, { label: string; color: string }> = {
  supervisor: { label: "Supervisor", color: "#e67e22" },
  senior_supervisor: { label: "Senior Supervisor", color: "#e74c3c" },
  lead_supervisor: { label: "Lead Supervisor", color: "#9b59b6" },
  admin: { label: "Admin", color: "#e74c3c" },
};

const StaffPage: React.FC = () => {
  const { user } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const routeState = (location.state as StaffRouteState | null) ?? null;
  const [activeTab, setActiveTab] = useState<StaffTab>(() =>
    isStaffTab(routeState?.staffTab) ? routeState.staffTab : "overview"
  );
  const toast = useToast();

  const perms = user?.permissions;
  const isSupervisorPlus =
    perms?.isSupervisor || perms?.isAdmin || (perms?.administration ?? 0) >= 4;

  if (!isSupervisorPlus || !perms || !user) {
    return <Navigate to="/" replace />;
  }

  const isAdmin = !!perms.isAdmin;
  const adminLevel = perms.administration ?? 0;
  const isSeniorSupervisor = isAdmin || adminLevel >= 6;
  const isLeadSupervisor = isAdmin || adminLevel >= 8;
  const discordUserId = user.discord?.id ?? null;

  // Determine role for badge display
  const roleKey = isAdmin
    ? "admin"
    : isLeadSupervisor
      ? "lead_supervisor"
      : isSeniorSupervisor
        ? "senior_supervisor"
        : "supervisor";
  const roleInfo = ROLE_LABELS[roleKey];

  const tabs: { key: StaffTab; label: string; visible: boolean }[] = [
    { key: "overview", label: "Overview", visible: true },
    { key: "leaderboard", label: "Leaderboard", visible: true },
    { key: "controlcenter", label: "Control Center", visible: true },
    { key: "moderations", label: "Moderations", visible: true },
    { key: "loa", label: "LOA", visible: true },
    { key: "shifts", label: "Shifts", visible: true },
    { key: "strikes", label: "Strikes", visible: isSeniorSupervisor },
    { key: "mystats", label: "My Stats", visible: true },
  ];

  useEffect(() => {
    if (!isStaffTab(routeState?.staffTab)) return;
    setActiveTab(routeState.staffTab);
  }, [location.key, routeState?.staffTab]);

  useEffect(() => {
    if (!routeState?.scrollTarget || activeTab !== "controlcenter") return;
    const frame = window.requestAnimationFrame(() => {
      const target = document.getElementById(routeState.scrollTarget ?? STAFF_CONTROL_CENTER_TARGET);
      target?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [activeTab, location.key, routeState?.scrollTarget]);

  return (
    <AppShell
      headerProps={{ activeTab: "staff" as never, title: "Staff Dashboard", showLiveDot: true, liveLabel: "Live" }}
      styles={`${globalStyles}\n${staffStyles}\n${moderationStyles}`}
    >
      <div className="staff-page">
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 12,
            marginBottom: 20,
          }}
        >
          <span
            className="staff-role-badge"
            style={{
              background: `${roleInfo.color}25`,
              color: roleInfo.color,
              border: `1px solid ${roleInfo.color}50`,
            }}
          >
            {roleInfo.label}
          </span>
        </div>

        <div className="staff-tabs">
          {tabs
            .filter((t) => t.visible)
            .map((t) => (
              <button
                key={t.key}
                className={`staff-tab${activeTab === t.key ? " staff-tab--active" : ""}`}
                onClick={() => setActiveTab(t.key)}
              >
                {t.label}
              </button>
            ))}
        </div>

        {activeTab === "overview" && (
          <OverviewTab
            discordUserId={discordUserId}
            toast={toast}
            navigate={navigate}
          />
        )}
        {activeTab === "leaderboard" && <LeaderboardTab />}
        {activeTab === "controlcenter" && (
          <div id={STAFF_CONTROL_CENTER_TARGET}>
            <ModerationPage
              embedded
              preset={routeState?.moderationPreset ?? null}
              presetToken={location.key}
            />
          </div>
        )}
        {activeTab === "moderations" && (
          <ModerationsTab canEdit={isSeniorSupervisor} toast={toast} navigate={navigate} />
        )}
        {activeTab === "loa" && (
          <LOATab
            canDecide={isSeniorSupervisor}
            canEnd={isLeadSupervisor}
            discordUserId={discordUserId}
            toast={toast}
          />
        )}
        {activeTab === "shifts" && (
          <ShiftsTab
            discordUserId={discordUserId}
            isLeadSupervisor={isLeadSupervisor}
            toast={toast}
          />
        )}
        {activeTab === "strikes" && isSeniorSupervisor && (
          <StrikesTab canIssue={isLeadSupervisor} toast={toast} />
        )}
        {activeTab === "mystats" && (
          <MyStatsTab discordUserId={discordUserId} isSeniorSupervisor={isSeniorSupervisor} />
        )}
      </div>

      {toast.el}
    </AppShell>
  );
};

export default StaffPage;
