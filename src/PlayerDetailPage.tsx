import React, { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import AppShell from "./components/AppShell";
import { Avatar } from "./components/Avatar";
import { globalStyles } from "./dashboard";
import {
  resolveCurrentRunSelection,
  shouldIncludeRunInRouteRunsList,
} from "./api/routeRuns";
import { usePlayerDetail } from "./hooks/usePlayerDetail";
import { useAvatar } from "./hooks/useAvatar";
import { useLivePlayers } from "./hooks/useLivePlayers";
import { usePlayerCashLog } from "./hooks/usePlayerCashLog";
import { useModerationHistory } from "./hooks/useStaffData";
import { useAuth } from "./AuthGate";
import { Shield } from "lucide-react";
import { useCurrentRouteRun } from "./hooks/useCurrentRouteRun";
import { usePlayerEntitlements } from "./hooks/usePlayerEntitlements";
import { useEntitlementsCatalog } from "./hooks/useEntitlementsCatalog";
import { useRouteRun } from "./hooks/useRouteRun";
import { useRouteRuns } from "./hooks/useRouteRuns";
import { entitlementsCatalog, type CatalogBus } from "./data/entitlementsCatalog";
import { buildJoinUrl } from "./utils/joinUrl";
import { groupRankLabel, nameColorForPlayer } from "./utils/nameColor";
import { prettifyBusName, getBusImageSrc } from "./utils/busImages";
import { computeStopColorsFromLiveStops } from "./map/stopProgress";
import { getFallbackOrderedStopsForRoute } from "./map/routeStopOrdering";
import {
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

const playerDetailStyles = `
  .detail-table {
    width: 100%;
    border-collapse: collapse;
  }

  .detail-table th,
  .detail-table td {
    padding: 10px;
    text-align: left;
    border-bottom: 1px solid var(--border);
    font-size: 14px;
  }

  .detail-table tbody tr:hover {
    background: rgba(255, 255, 255, 0.03);
  }

  .table-muted {
    color: var(--muted);
    font-size: 13px;
  }

  .inline-error {
    margin: 0;
    color: #fca5a5;
    font-size: 13px;
  }

  .source-badge {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 4px 8px;
    border-radius: 999px;
    border: 1px solid var(--border);
    font-size: 12px;
    text-transform: capitalize;
  }

  .source-join {
    background: rgba(34, 197, 94, 0.15);
    color: #22c55e;
  }

  .source-interval {
    background: rgba(56, 189, 248, 0.15);
    color: #38bdf8;
  }

  .source-purchase {
    background: rgba(249, 115, 22, 0.15);
    color: #fb923c;
  }

  .cash-cell {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .cash-value {
    font-size: 18px;
    font-weight: 600;
  }

  .cash-time {
    font-size: 12px;
    color: var(--muted);
  }

  .cash-chart {
    height: 200px;
    background: rgba(255, 255, 255, 0.02);
    border: 1px solid var(--border);
    border-radius: 12px;
    padding: 12px;
    margin-bottom: 12px;
  }

  .cash-pagination {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    margin-top: 12px;
    flex-wrap: wrap;
  }

  .cash-page-controls {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .cash-page-select {
    padding: 6px 10px;
    border-radius: 10px;
    border: 1px solid var(--border);
    background: rgba(255, 255, 255, 0.05);
    color: var(--text);
  }

  .cash-page-btn {
    padding: 8px 12px;
    border-radius: 10px;
    border: 1px solid var(--border);
    background: rgba(255, 255, 255, 0.05);
    color: var(--text);
    cursor: pointer;
  }

  .cash-page-btn:disabled {
    opacity: 0.6;
    cursor: not-allowed;
  }

  .entitlement-toolbar {
    display: flex;
    justify-content: flex-end;
    margin-bottom: 10px;
  }

  .entitlement-toggle {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    padding: 8px 10px;
    border-radius: 10px;
    border: 1px solid var(--border);
    background: rgba(255, 255, 255, 0.03);
    font-size: 13px;
  }

  .entitlement-toggle input {
    width: 16px;
    height: 16px;
    accent-color: #4b7cff;
  }

  .entitlement-group {
    border: 1px solid var(--border);
    border-radius: 12px;
    padding: 12px;
    background: rgba(255, 255, 255, 0.02);
    display: grid;
    gap: 8px;
  }

  .entitlement-stack {
    display: grid;
    gap: 10px;
  }

  .entitlement-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    flex-wrap: wrap;
  }

  .entitlement-meta {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
    font-size: 13px;
  }

  .ownership-badge {
    padding: 4px 8px;
    border-radius: 999px;
    border: 1px solid var(--border);
    font-size: 12px;
  }

  .ownership-owned {
    background: rgba(34, 197, 94, 0.15);
    color: #22c55e;
  }

  .ownership-access {
    background: rgba(59, 130, 246, 0.15);
    color: #60a5fa;
  }

  .ownership-none {
    background: rgba(148, 163, 184, 0.2);
    color: var(--muted);
  }

  .wrap-list {
    display: grid;
    gap: 6px;
    padding-left: 12px;
  }

  .wrap-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    flex-wrap: wrap;
    font-size: 13px;
  }

  .wrap-name {
    font-weight: 500;
  }

  .entitlement-title {
    font-size: 16px;
    font-weight: 600;
  }

  .entitlement-subtitle {
    color: var(--muted);
    font-size: 12px;
  }

  .ownership-muted {
    opacity: 0.8;
  }

  .entitlement-group-muted {
    opacity: 0.75;
  }

  .wrap-row-muted {
    opacity: 0.75;
  }

  .route-runs-toolbar {
    margin: 12px 0;
    display: grid;
    gap: 8px;
  }

  .route-runs-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    flex-wrap: wrap;
  }

  .route-runs-select {
    padding: 8px 10px;
    border-radius: 10px;
    border: 1px solid var(--border);
    background: rgba(255, 255, 255, 0.05);
    color: var(--text);
    width: 100%;
  }

  .route-runs-muted {
    margin: 0;
    color: var(--muted);
    font-size: 12px;
  }

  .live-session-grid {
    display: grid;
    grid-template-columns: 340px minmax(0, 1fr);
    gap: 16px;
    margin-top: 8px;
  }

  @media (max-width: 900px) {
    .live-session-grid {
      grid-template-columns: minmax(0, 1fr);
    }
  }

  .live-session-left {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .live-stats-compact {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 8px;
  }

  .live-session-bus-hero {
    position: relative;
    width: 100%;
    aspect-ratio: 16 / 9;
    border-radius: 12px;
    overflow: hidden;
    border: 1px solid var(--border);
    background: rgba(255, 255, 255, 0.03);
    flex-shrink: 0;
  }

  .live-session-bus-hero img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
  }

  .live-session-bus-hero-empty {
    width: 100%;
    height: 100%;
    display: grid;
    place-items: center;
    color: var(--muted);
    font-size: 12px;
    letter-spacing: 0.06em;
    text-transform: uppercase;
  }

  .live-session-bus-watermark {
    position: absolute;
    left: 10px;
    bottom: 10px;
    display: flex;
    align-items: center;
    gap: 6px;
    max-width: calc(100% - 20px);
    padding: 6px 10px;
    border-radius: 999px;
    background: rgba(10, 16, 30, 0.6);
    border: 1px solid rgba(255, 255, 255, 0.1);
    backdrop-filter: blur(8px);
    -webkit-backdrop-filter: blur(8px);
    font-size: 11px;
    font-weight: 600;
    color: rgba(255, 255, 255, 0.9);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .live-session-tile {
    border-radius: 10px;
    border: 1px solid var(--border);
    background: rgba(255, 255, 255, 0.03);
    padding: 10px;
  }

  .live-session-tile-label {
    margin: 0;
    font-size: 10px;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--muted);
  }

  .live-session-tile-value {
    margin: 3px 0 0;
    font-size: 14px;
    font-weight: 700;
    word-break: break-word;
  }

  .live-session-tile-subtle {
    margin: 3px 0 0;
    font-size: 11px;
    color: var(--muted);
  }

  .route-timeline-col {
    display: flex;
    flex-direction: column;
    gap: 0;
    min-height: 0;
    overflow-y: auto;
  }

  .route-timeline-col::-webkit-scrollbar {
    width: 5px;
  }

  .route-timeline-col::-webkit-scrollbar-thumb {
    border-radius: 999px;
    background: rgba(148, 163, 184, 0.35);
  }

  .route-timeline-header {
    border-radius: 12px 12px 0 0;
    border: 1px solid var(--border);
    background: rgba(255, 255, 255, 0.03);
    padding: 16px 18px;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .route-timeline-header-top {
    display: flex;
    align-items: center;
    gap: 10px;
    flex-wrap: wrap;
  }

  .route-timeline-route-badge {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    padding: 4px 10px;
    border-radius: 6px;
    background: rgba(251, 147, 60, 0.2);
    border: 1px solid rgba(251, 147, 60, 0.4);
    color: #fb923c;
    font-size: 13px;
    font-weight: 700;
    letter-spacing: 0.04em;
    white-space: nowrap;
  }

  .route-timeline-title {
    font-size: 16px;
    font-weight: 600;
    margin: 0;
  }

  .route-timeline-meta {
    display: flex;
    align-items: center;
    gap: 12px;
    flex-wrap: wrap;
    font-size: 12px;
    color: var(--muted);
  }

  .route-timeline-meta-item {
    display: inline-flex;
    align-items: center;
    gap: 4px;
  }

  .route-timeline-next-stop {
    border-left: 1px solid var(--border);
    border-right: 1px solid var(--border);
    background: rgba(251, 147, 60, 0.06);
    border-top: 1px solid rgba(251, 147, 60, 0.15);
    border-bottom: 1px solid rgba(251, 147, 60, 0.15);
    padding: 12px 18px;
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 15px;
    font-weight: 600;
  }

  .route-timeline-next-stop-icon {
    font-size: 18px;
    line-height: 1;
  }

  .route-timeline-list {
    border: 1px solid var(--border);
    border-top: none;
    border-radius: 0 0 12px 12px;
    background: rgba(255, 255, 255, 0.02);
    padding: 8px 0;
  }

  .route-timeline-stop {
    display: flex;
    align-items: center;
    gap: 0;
    padding: 0 18px;
    cursor: pointer;
    transition: background 0.15s;
    min-height: 36px;
  }

  .route-timeline-stop:hover {
    background: rgba(255, 255, 255, 0.04);
  }

  .route-timeline-line-col {
    display: flex;
    flex-direction: column;
    align-items: center;
    width: 24px;
    flex-shrink: 0;
    align-self: stretch;
    position: relative;
  }

  .route-timeline-line-segment {
    width: 2px;
    flex: 1;
    transition: background 0.6s ease;
  }

  .route-timeline-dot {
    width: 10px;
    height: 10px;
    border-radius: 50%;
    flex-shrink: 0;
    border: 2px solid var(--bg, #0b0f1e);
    box-sizing: content-box;
    z-index: 1;
    transition: background 0.6s ease, transform 0.3s ease, box-shadow 0.3s ease;
  }

  .route-timeline-dot--current {
    transform: scale(1.3);
    box-shadow: 0 0 8px rgba(34, 197, 94, 0.5);
  }

  .route-timeline-dot--next {
    transform: scale(1.2);
    box-shadow: 0 0 8px rgba(251, 147, 60, 0.45);
  }

  .route-timeline-dot-green {
    background: #22c55e;
  }

  .route-timeline-dot-orange {
    background: #fb923c;
  }

  .route-timeline-dot-grey {
    background: #94a3b8;
  }

  .route-timeline-line-green {
    background: #22c55e;
  }

  .route-timeline-line-orange {
    background: #fb923c;
  }

  .route-timeline-line-grey {
    background: rgba(148, 163, 184, 0.3);
  }

  .route-timeline-stop-name {
    padding: 8px 0 8px 10px;
    font-size: 13px;
    font-weight: 500;
    flex: 1;
    min-width: 0;
    word-break: break-word;
    transition: color 0.6s ease;
  }

  .route-timeline-stop-name-green {
    color: #22c55e;
  }

  .route-timeline-stop-name-orange {
    color: #fb923c;
    font-weight: 600;
  }

  .route-timeline-stop-name-grey {
    color: var(--muted);
  }

  .route-timeline-stop-status {
    font-size: 11px;
    color: var(--muted);
    padding-right: 4px;
    white-space: nowrap;
    animation: rt-status-slide 0.4s ease both;
  }

  @keyframes rt-status-slide {
    from {
      opacity: 0;
      transform: translateX(8px);
    }
    to {
      opacity: 1;
      transform: translateX(0);
    }
  }

  .route-timeline-empty {
    padding: 24px 18px;
    text-align: center;
    color: var(--muted);
    font-size: 13px;
    border: 1px solid var(--border);
    border-top: none;
    border-radius: 0 0 12px 12px;
    background: rgba(255, 255, 255, 0.02);
  }
`;

const formatPlayTime = (totalSeconds: number) => {
  if (!Number.isFinite(totalSeconds) || totalSeconds <= 0) return "0m";
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  if (hours === 0) return `${minutes}m`;
  return `${hours}h ${minutes}m`;
};

const formatDate = (value: string | null) => {
  if (!value) return "Unknown";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString();
};

const formatEpochSeconds = (value: number | null | undefined) => {
  if (!value || value <= 0) return "-";
  const date = new Date(value * 1000);
  if (Number.isNaN(date.getTime())) return "-";
  return date.toLocaleString();
};

const formatEpochShort = (value: number | null | undefined) => {
  if (!value || value <= 0) return "-";
  const date = new Date(value * 1000);
  if (Number.isNaN(date.getTime())) return "-";
  return date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
};

const formatNumber = (value: unknown): string => {
  if (value === null || value === undefined) return "—";
  const numeric = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(numeric)) {
    if (numeric === Infinity) return "∞";
    if (numeric === -Infinity) return "-∞";
    return "—";
  }
  if (Number.isNaN(numeric)) return "—";
  return numeric.toLocaleString();
};

const humanizeKey = (value: string) => {
  if (!value) return "-";
  const cleaned = value.replace(/^wrap:/i, "").replace(/^bus:/i, "");
  const tokens = cleaned.split(":").filter(Boolean);
  const last = tokens[tokens.length - 1] ?? cleaned;
  const withSpaces = last
    .replace(/[_-]+/g, " ")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .trim();
  return withSpaces
    .split(" ")
    .map((part) => (part ? part[0].toUpperCase() + part.slice(1) : part))
    .join(" ");
};

const formatBusTitle = (key: string) => {
  const cleaned = key.replace(/^bus:/i, "");
  const parts = cleaned.split(":");
  const last = parts[parts.length - 1] ?? cleaned;
  const match = /^(\d+)(.*)$/.exec(last);
  if (match) {
    const suffix = match[2].trim();
    return `${match[1]}${suffix ? ` ${suffix}` : ""}`;
  }
  return humanizeKey(last);
};


const PlayerDetailPage: React.FC = () => {
  const { robloxUserId } = useParams<{ robloxUserId: string }>();
  const playerId = Number(robloxUserId);
  const navigate = useNavigate();
  const { user: authUser } = useAuth();
  const { data, loading, error, refetch } = usePlayerDetail(robloxUserId ?? "");
  const { avatarUrl } = useAvatar(playerId);
  const { data: livePlayers, loading: liveLoading } = useLivePlayers();
  const cashLogQuery = usePlayerCashLog(playerId, 500);
  const entitlementsQuery = usePlayerEntitlements(playerId);
  const catalogQuery = useEntitlementsCatalog();
  const isSupervisorPlus =
    authUser?.permissions?.isSupervisor || authUser?.permissions?.isAdmin;
  const [showModHistory, setShowModHistory] = useState(false);
  const modHistoryQuery = useModerationHistory(
    showModHistory && robloxUserId ? robloxUserId : null
  );
  const [selectedServerId, setSelectedServerId] = useState<string | null>(null);
  const [showAllEntitlements, setShowAllEntitlements] = useState(false);
  const [cashPage, setCashPage] = useState(1);
  const [cashPageSize, setCashPageSize] = useState(10);
  const [activeRouteRunId, setActiveRouteRunId] = useState<string | null>(null);
  const [selectedRouteRunId, setSelectedRouteRunId] = useState<string | null>(null);
  const defaultRunSelectionRef = useRef<string | null>(null);
  const routeRunsQuery = useRouteRuns(selectedServerId, Number.isFinite(playerId) ? playerId : null, 24);
  const { data: currentRouteRun, isFetched: currentRouteRunFetched } = useCurrentRouteRun(
    selectedServerId,
    Number.isFinite(playerId) ? playerId : null
  );
  useRouteRun(activeRouteRunId, {
    enabled: activeRouteRunId !== null && currentRouteRun?.id !== activeRouteRunId,
    refetchIntervalMs: false,
  });
  const currentRunSelection = resolveCurrentRunSelection(currentRouteRun);
  const filteredRouteRuns = useMemo(
    () => (routeRunsQuery.data ?? []).filter((run) => shouldIncludeRunInRouteRunsList(run)),
    [routeRunsQuery.data]
  );
  const runContextKey =
    selectedServerId && Number.isFinite(playerId) ? `${selectedServerId}:${playerId}` : null;

  useEffect(() => {
    if (data?.currentServer?.id) {
      setSelectedServerId(data.currentServer.id);
    }
  }, [data?.currentServer?.id]);

  useEffect(() => {
    setCashPage(1);
  }, [playerId, cashPageSize]);

  useEffect(() => {
    setActiveRouteRunId(null);
    setSelectedRouteRunId(null);
    defaultRunSelectionRef.current = null;
  }, [runContextKey]);

  useEffect(() => {
    if (!runContextKey) return;
    if (!currentRouteRunFetched) return;
    if (defaultRunSelectionRef.current === runContextKey) return;
    setActiveRouteRunId(currentRunSelection.activeRouteRunId);
    setSelectedRouteRunId(currentRunSelection.selectedRouteRunId);
    defaultRunSelectionRef.current = runContextKey;
  }, [currentRouteRunFetched, currentRunSelection, runContextKey]);

  const liveServerForPlayer = useMemo(() => {
    if (!livePlayers?.servers?.length || !Number.isFinite(playerId)) return null;
    return livePlayers.servers.find((server) =>
      (server.players || []).some((p) => p.userId === playerId)
    );
  }, [livePlayers, playerId]);

  const livePlayer = useMemo(() => {
    if (!liveServerForPlayer) return null;
    return (liveServerForPlayer.players || []).find((p) => p.userId === playerId) ?? null;
  }, [liveServerForPlayer, playerId]);

  useEffect(() => {
    if (!selectedServerId && liveServerForPlayer) {
      setSelectedServerId(liveServerForPlayer.serverId);
    }
  }, [liveServerForPlayer, selectedServerId]);

  const cashRows = useMemo(() => cashLogQuery.data ?? [], [cashLogQuery.data]);
  const sortedCashRows = useMemo(
    () => [...cashRows].sort((a, b) => b.ts - a.ts),
    [cashRows]
  );
  const cashRowsWithDelta = useMemo(
    () =>
      sortedCashRows.map((row, idx) => {
        const next = sortedCashRows[idx + 1];
        const delta = next ? row.cash - next.cash : null;
        return { row, delta };
      }),
    [sortedCashRows]
  );
  const totalCashPages = useMemo(
    () => Math.max(1, Math.ceil(sortedCashRows.length / cashPageSize)),
    [sortedCashRows.length, cashPageSize]
  );
  const pagedCashRows = useMemo(() => {
    const start = (cashPage - 1) * cashPageSize;
    const end = start + cashPageSize;
    return cashRowsWithDelta.slice(start, end);
  }, [cashPage, cashPageSize, cashRowsWithDelta]);
  useEffect(() => {
    setCashPage((current) => (current > totalCashPages ? totalCashPages : current));
  }, [totalCashPages]);
  const cashChartData = useMemo(() => {
    return [...cashRows]
      .slice()
      .sort((a, b) => a.ts - b.ts)
      .map((row) => ({ t: row.ts, cash: row.cash }));
  }, [cashRows]);

  const catalogBuses = useMemo(() => {
    if (catalogQuery.data?.buses?.length) {
      return catalogQuery.data.buses.map((bus) => ({
        key: bus.key,
        name: bus.name ?? formatBusTitle(bus.key),
        wraps: (bus.wraps ?? []).map((wrap) => ({
          key: wrap.key,
          name: wrap.name ?? humanizeKey(wrap.key),
          busKey: wrap.busKey ?? bus.key,
        })),
      })) as CatalogBus[];
    }
    return entitlementsCatalog;
  }, [catalogQuery.data]);

  const entitlementMap = useMemo(() => {
    const map = new Map<string, { owned: boolean; access: boolean; lastChangedAt?: number }>();
    entitlementsQuery.data?.buses?.forEach((bus) => {
      map.set(bus.key, {
        owned: bus.owned,
        access: bus.access,
        lastChangedAt: bus.lastChangedAt,
      });
    });
    entitlementsQuery.data?.wraps?.forEach((wrap) => {
      if (wrap.key === "wrap:ALL:No Wrap") return;
      map.set(wrap.key, {
        owned: wrap.owned,
        access: wrap.access,
        lastChangedAt: wrap.lastChangedAt,
      });
    });
    return map;
  }, [entitlementsQuery.data]);

  const mergedEntitlements = useMemo(() => {
    const filteredCatalog = catalogBuses.filter((bus) => {
      const lowered = bus.key.toLowerCase();
      const name = bus.name.toLowerCase();
      if (lowered.includes("unassigned") || name.includes("unassigned")) return false;
      return true;
    });
    return filteredCatalog.map((bus) => {
      const busEntitlement = entitlementMap.get(bus.key);
      const mergedBus = {
        ...bus,
        owned: busEntitlement?.owned ?? false,
        access: busEntitlement?.access ?? false,
        lastChangedAt: busEntitlement?.lastChangedAt,
      };
      const mergedWraps = bus.wraps
        .filter((wrap) => wrap.key !== "wrap:ALL:No Wrap")
        .map((wrap) => {
        const wrapEntitlement = entitlementMap.get(wrap.key);
        return {
          ...wrap,
          owned: wrapEntitlement?.owned ?? false,
          access: wrapEntitlement?.access ?? false,
          lastChangedAt: wrapEntitlement?.lastChangedAt,
        };
      });
      return { bus: mergedBus, wraps: mergedWraps };
    });
  }, [catalogBuses, entitlementMap]);

  const visibleEntitlementGroups = useMemo(() => {
    if (showAllEntitlements) return mergedEntitlements;
    return mergedEntitlements
      .map((group) => ({
        ...group,
        wraps: group.wraps.filter((wrap) => wrap.owned || wrap.access),
      }))
      .filter((group) => group.bus.owned || group.bus.access || group.wraps.length > 0);
  }, [mergedEntitlements, showAllEntitlements]);

  const combinedStyles = `${globalStyles}\n${playerDetailStyles}`;

  if (loading) {
    return (
      <div className="dashboard">
        <style>{globalStyles}</style>
        <p className="muted" style={{ textAlign: "center" }}>
          Loading player...
        </p>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="dashboard">
        <style>{globalStyles}</style>
        <p className="muted" style={{ textAlign: "center" }}>
          {error || "Player not found."}
        </p>
        <div style={{ display: "flex", justifyContent: "center", marginTop: 12 }}>
          <button className="view-map" onClick={() => navigate("/players")}>
            Back to players
          </button>
          <button className="view-map" style={{ marginLeft: 8 }} onClick={() => refetch()}>
            Retry
          </button>
        </div>
      </div>
    );
  }

  const color = nameColorForPlayer({
    groupRank: data.groupRank,
    role: data.currentStats?.role ?? null,
    hasAccount: data.hasAccount,
  });
  const isOnline = data.isOnline && !!data.currentServer;
  const onlineChip = isOnline
    ? `Online - ${data.currentServer?.name || data.currentServer?.id || "-"}`
    : `Offline - Last seen ${formatDate(data.lastSeenAt)}`;

  return (
    <AppShell
      headerProps={{
        activeTab: "players",
        showLiveDot: true,
        liveLabel: liveLoading ? "Syncing" : "Live",
        title: "Player detail",
      }}
      styles={combinedStyles}
    >
      <div style={{ marginBottom: 12 }}>
        <button className="view-map" onClick={() => navigate("/players")}>
          Back to players
        </button>
      </div>

      <section className="panel">
        <div className="panel-header" style={{ alignItems: "center" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
            <Avatar
              src={avatarUrl ?? ""}
              alt={`${data.displayName} avatar`}
              className="avatar"
              style={{ width: 72, height: 72, borderRadius: 18 }}
            />
            <div>
              <h2 style={{ margin: 0, color: color ?? "inherit" }}>{data.displayName}</h2>
              <p className="muted small" style={{ marginTop: 4 }}>
                <a
                  href={`https://www.roblox.com/users/${data.robloxUserId}/profile`}
                  target="_blank"
                  rel="noreferrer"
                  className="username-link"
                >
                  @{data.username}
                </a>
              </p>
              <p className="muted small">{groupRankLabel(data.groupRank)}</p>
              <p className="muted small">
                Dashboard account: {data.hasAccount ? "Linked" : "Not linked"}
              </p>
              <div style={{ display: "flex", gap: 8, marginTop: 8, flexWrap: "wrap" }}>
                <span className="pill">Rank {data.groupRank}</span>
                <span
                  className="pill"
                  style={{
                    background: isOnline ? "rgba(34,197,94,0.15)" : "rgba(148,163,184,0.2)",
                    color: isOnline ? "#22c55e" : "inherit",
                  }}
                >
                  {onlineChip}
                </span>
                {isOnline && data.currentServer?.id && (
                  <button
                    className="view-map"
                    onClick={() => {
                      const params = new URLSearchParams();
                      params.set("server", data.currentServer!.id);
                      params.set("player", String(data.robloxUserId));
                      navigate(`/?${params.toString()}`);
                    }}
                  >
                    View server
                  </button>
                )}
                {isOnline && data.currentServer?.placeId && data.currentServer?.jobId && (
                  <button
                    className="join-button"
                    onClick={() => {
                      const url = buildJoinUrl(data.currentServer?.placeId, data.currentServer?.jobId);
                      if (url) window.location.href = url;
                    }}
                  >
                    Join server
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      {isSupervisorPlus && (
        <section className="panel" style={{ marginTop: 16 }}>
          <div className="panel-header" style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <h3 style={{ margin: 0 }}>Moderation History</h3>
            <button
              className="view-map"
              style={{ display: "inline-flex", alignItems: "center", gap: 4 }}
              onClick={() => setShowModHistory((v) => !v)}
            >
              <Shield size={14} />
              {showModHistory ? "Hide" : "Show"} History
            </button>
          </div>
          {showModHistory && (
            <div style={{ marginTop: 12 }}>
              {modHistoryQuery.isLoading ? (
                <p className="muted small">Loading moderation history...</p>
              ) : modHistoryQuery.error ? (
                <p className="inline-error">{modHistoryQuery.error.message}</p>
              ) : !modHistoryQuery.data?.moderations?.length ? (
                <p className="muted small">No moderation history for this player.</p>
              ) : (
                <table className="detail-table">
                  <thead>
                    <tr>
                      <th>Case</th>
                      <th>Moderator</th>
                      <th>Punishment</th>
                      <th>Reason</th>
                      <th>Date</th>
                    </tr>
                  </thead>
                  <tbody>
                    {modHistoryQuery.data.moderations.map((mod) => (
                      <tr key={mod.caseId}>
                        <td>#{mod.caseId}</td>
                        <td>{mod.moderatorName}</td>
                        <td>{mod.punishment}</td>
                        <td style={{ maxWidth: 200, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={mod.reason}>
                          {mod.reason}
                        </td>
                        <td style={{ whiteSpace: "nowrap" }}>
                          {new Date(mod.createdAt).toLocaleDateString()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}
        </section>
      )}

      <div className="role-grid">
        <div className="role-card">
          <p className="muted small">Total play time</p>
          <h3>{formatPlayTime(data.totalPlayTimeSeconds)}</h3>
        </div>
        <div className="role-card">
          <p className="muted small">Last cash</p>
          <h3>{formatNumber(data.lastCash)}</h3>
        </div>
        <div className="role-card">
          <p className="muted small">Group rank</p>
          <h3>{data.groupRank}</h3>
        </div>
        <div className="role-card">
          <p className="muted small">Last seen</p>
          <h3>{formatDate(data.lastSeenAt)}</h3>
        </div>
      </div>

      {isOnline && data.currentStats && (() => {
        const lp = livePlayer;
        const isBusOperator = (lp?.team?.trim() || data.currentStats.role || "").toLowerCase() === "bus operator";
        const busRaw = lp?.bus ?? null;
        const prettyBus = prettifyBusName(busRaw)?.replace(/^bus\s+/i, "") ?? null;
        const busImgSrc = getBusImageSrc(busRaw);
        const busLabel = prettyBus ?? "Unknown Bus";
        const vehicleVal = lp?.vehicle == null || lp.vehicle === "" ? "N/A" : String(lp.vehicle);
        const routeCode = lp?.routeCode?.trim() || null;
        const routeVal = routeCode || "N/A";
        const currentStopName = lp?.currentStopCode?.trim() || null;
        const nextStopName = lp?.nextStop?.trim() || null;
        const speedVal = typeof lp?.speed === "number" ? lp.speed : typeof lp?.speedMph === "number" ? lp.speedMph : null;
        const milesVal = typeof lp?.gameMiles === "number" ? lp.gameMiles : typeof lp?.miles === "number" ? lp.miles : typeof data.currentStats.miles === "number" ? data.currentStats.miles : null;
        const cashVal = lp?.cash ?? data.currentStats.cash ?? null;
        const roleVal = lp?.team?.trim() || data.currentStats.role || "Unknown";
        const rankVal = lp?.rank?.trim() || String(data.groupRank);
        const serviceStatus = typeof lp?.freedriveEnabled === "boolean" ? (lp.freedriveEnabled ? "Freedrive" : "on-duty") : "N/A";

        const orderedStops: string[] =
          (lp?.orderedRouteStops as string[] | null | undefined) ??
          getFallbackOrderedStopsForRoute(routeCode) ??
          [];
        const stopColors = computeStopColorsFromLiveStops({
          routeStops: orderedStops,
          currentStop: currentStopName,
          nextStop: nextStopName,
        });
        const routeTitle = orderedStops.length >= 2
          ? `${orderedStops[0]} to ${orderedStops[orderedStops.length - 1]}`
          : null;
        const isDeadhead = stopColors.isDeadheading && !!nextStopName;
        const serverId = data.currentServer?.id ?? selectedServerId ?? "";
        const handleStopClick = (stopName: string) => {
          const params = new URLSearchParams();
          if (serverId) params.set("server", serverId);
          params.set("stop", stopName);
          navigate(`/?${params.toString()}`);
        };

        return (
        <section className="panel" style={{ marginBottom: 16 }}>
          <div className="panel-header">
            <div>
              <p className="muted small">Current session</p>
              <h3 style={{ margin: 0 }}>{data.currentServer?.name || data.currentServer?.id || "-"}</h3>
            </div>
          </div>

          <div className={isBusOperator ? "live-session-grid" : ""}>
            <div className="live-session-left">
              {isBusOperator && (
                <div className="live-session-bus-hero">
                  {busImgSrc ? (
                    <img src={busImgSrc} alt={busLabel} />
                  ) : (
                    <div className="live-session-bus-hero-empty">No bus image</div>
                  )}
                  <div className="live-session-bus-watermark">{busLabel}</div>
                </div>
              )}

              <div className="live-stats-compact">
                <div className="live-session-tile">
                  <p className="live-session-tile-label">Role / Rank</p>
                  <p className="live-session-tile-value">{roleVal}</p>
                  <p className="live-session-tile-subtle">Rank {rankVal}</p>
                </div>
                <div className="live-session-tile">
                  <p className="live-session-tile-label">Cash</p>
                  <p className="live-session-tile-value">{cashVal === null ? "N/A" : formatNumber(cashVal)}</p>
                </div>
                <div className="live-session-tile">
                  <p className="live-session-tile-label">Speed</p>
                  <p className="live-session-tile-value">{speedVal === null ? "N/A" : `${Math.round(speedVal)} mph`}</p>
                </div>
                <div className="live-session-tile">
                  <p className="live-session-tile-label">Miles</p>
                  <p className="live-session-tile-value">{milesVal === null ? "N/A" : milesVal.toFixed(2)}</p>
                </div>
                {isBusOperator && (
                  <>
                    <div className="live-session-tile">
                      <p className="live-session-tile-label">Route</p>
                      <p className="live-session-tile-value">{routeVal}</p>
                      <p className="live-session-tile-subtle">{serviceStatus}</p>
                    </div>
                    <div className="live-session-tile">
                      <p className="live-session-tile-label">Vehicle</p>
                      <p className="live-session-tile-value">{vehicleVal}</p>
                      <p className="live-session-tile-subtle">{busLabel}</p>
                    </div>
                    <div className="live-session-tile">
                      <p className="live-session-tile-label">Current Stop</p>
                      <p className="live-session-tile-value">{currentStopName || "N/A"}</p>
                    </div>
                    <div className="live-session-tile">
                      <p className="live-session-tile-label">Next Stop</p>
                      <p className="live-session-tile-value">{nextStopName || "N/A"}</p>
                    </div>
                  </>
                )}
              </div>

              {isBusOperator && (
                <div className="route-runs-toolbar" style={{ margin: 0 }}>
                  <div className="route-runs-header">
                    <p className="muted small" style={{ margin: 0 }}>Route Runs (Last 24h)</p>
                    {selectedRouteRunId !== null &&
                    (selectedRouteRunId !== currentRunSelection.selectedRouteRunId ||
                      activeRouteRunId !== currentRunSelection.activeRouteRunId) ? (
                      <button
                        type="button"
                        className="cash-page-btn"
                        onClick={() => {
                          setActiveRouteRunId(currentRunSelection.activeRouteRunId);
                          setSelectedRouteRunId(currentRunSelection.selectedRouteRunId);
                        }}
                      >
                        Back to Current Run
                      </button>
                    ) : null}
                  </div>
                  {routeRunsQuery.isLoading ? (
                    <p className="route-runs-muted">Loading route runs...</p>
                  ) : null}
                  {routeRunsQuery.error ? (
                    <p className="route-runs-muted">Unable to load route runs.</p>
                  ) : null}
                  {!routeRunsQuery.isLoading && !routeRunsQuery.error && (
                    <select
                      className="route-runs-select"
                      value={selectedRouteRunId ?? ""}
                      onChange={(event) => {
                        const next = event.target.value.trim();
                        if (next.length === 0) {
                          setActiveRouteRunId(currentRunSelection.activeRouteRunId);
                          setSelectedRouteRunId(currentRunSelection.selectedRouteRunId);
                          return;
                        }
                        setActiveRouteRunId(next);
                        setSelectedRouteRunId(next);
                      }}
                    >
                      <option value="">No Run Selected</option>
                      {filteredRouteRuns.map((run) => (
                        <option key={run.id} value={run.id}>
                          {(run.route_code ?? "Unknown route").trim()} | {formatPlayTime(run.duration_s ?? 0)} | {run.vehicle ?? "Unknown vehicle"}
                        </option>
                      ))}
                    </select>
                  )}
                  {!routeRunsQuery.isLoading &&
                  !routeRunsQuery.error &&
                  filteredRouteRuns.length === 0 ? (
                    <p className="route-runs-muted">No route runs in the last 24 hours.</p>
                  ) : null}
                </div>
              )}
            </div>

            {isBusOperator && (
              <div className="route-timeline-col">
                <div className="route-timeline-header">
                  <div className="route-timeline-header-top">
                    {routeCode && (
                      <span className="route-timeline-route-badge">{routeCode}</span>
                    )}
                    <p className="route-timeline-title">
                      {routeTitle ?? "Route"}
                    </p>
                  </div>
                  <div className="route-timeline-meta">
                    <span className="route-timeline-meta-item">
                      {busLabel}
                    </span>
                    {vehicleVal !== "N/A" && (
                      <span className="route-timeline-meta-item">
                        # Vehicle {vehicleVal}
                      </span>
                    )}
                    {speedVal !== null && (
                      <span className="route-timeline-meta-item">
                        {Math.round(speedVal)} mph
                      </span>
                    )}
                  </div>
                </div>

                {isDeadhead ? (
                  <div className="route-timeline-next-stop" style={{ background: "rgba(148, 163, 184, 0.08)", borderColor: "rgba(148, 163, 184, 0.2)" }}>
                    <span className="route-timeline-next-stop-icon">
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#94a3b8" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/></svg>
                    </span>
                    <span style={{ color: "#94a3b8" }}>Deadheading to {nextStopName}.</span>
                  </div>
                ) : nextStopName ? (
                  <div className="route-timeline-next-stop">
                    <span className="route-timeline-next-stop-icon">
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#fb923c" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/></svg>
                    </span>
                    The next stop is {nextStopName}.
                  </div>
                ) : null}

                {orderedStops.length > 0 ? (
                  <div className="route-timeline-list">
                    {orderedStops.map((stop, idx) => {
                      const color = stopColors.colors[idx] ?? "grey";
                      const prevColor = idx > 0 ? (stopColors.colors[idx - 1] ?? "grey") : color;
                      const nextColor = idx < orderedStops.length - 1 ? (stopColors.colors[idx + 1] ?? "grey") : color;
                      const topLineColor = idx === 0 ? "transparent" : (prevColor === "green" && color === "green" ? "green" : prevColor === "green" && color !== "green" ? "orange" : color === "green" ? "green" : "grey");
                      const bottomLineColor = idx === orderedStops.length - 1 ? "transparent" : (color === "green" && nextColor === "green" ? "green" : color === "green" && nextColor !== "green" ? "orange" : "grey");
                      const isCurrent = idx === stopColors.currentStopIndex;
                      const isNext = idx === stopColors.nextStopIndex;

                      return (
                        <div
                          key={`${stop}-${idx}`}
                          className="route-timeline-stop"
                          onClick={() => handleStopClick(stop)}
                          role="button"
                          tabIndex={0}
                          onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") handleStopClick(stop); }}
                        >
                          <div className="route-timeline-line-col">
                            <div
                              className={`route-timeline-line-segment ${topLineColor === "transparent" ? "" : `route-timeline-line-${topLineColor}`}`}
                              style={topLineColor === "transparent" ? { background: "transparent" } : undefined}
                            />
                            <div className={`route-timeline-dot route-timeline-dot-${color}${isCurrent ? " route-timeline-dot--current" : isNext ? " route-timeline-dot--next" : ""}`} />
                            <div
                              className={`route-timeline-line-segment ${bottomLineColor === "transparent" ? "" : `route-timeline-line-${bottomLineColor}`}`}
                              style={bottomLineColor === "transparent" ? { background: "transparent" } : undefined}
                            />
                          </div>
                          <span className={`route-timeline-stop-name route-timeline-stop-name-${color}`}>
                            {stop}
                          </span>
                          {isCurrent && (
                            <span className="route-timeline-stop-status" style={{ color: "#22c55e" }}>Current</span>
                          )}
                          {isNext && !isCurrent && (
                            <span className="route-timeline-stop-status" style={{ color: "#fb923c" }}>Next</span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="route-timeline-empty">
                    No route stop data available.
                  </div>
                )}
              </div>
            )}
          </div>
        </section>
        );
      })()}

      <section className="panel">
        <div className="panel-header">
          <div>
            <p className="muted small">Economy</p>
            <h3 style={{ margin: 0 }}>Cash Log</h3>
            <p className="muted">Recent cash snapshots and deltas.</p>
          </div>
        </div>
        {cashLogQuery.isLoading && <p className="muted">Loading cash log...</p>}
        {cashLogQuery.error && (
          <p className="inline-error">Unable to load cash log: {cashLogQuery.error.message}</p>
        )}
        {!cashLogQuery.isLoading && !cashLogQuery.error && (
          <>
            <div className="cash-chart">
              {cashChartData.length > 1 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={cashChartData}>
                    <XAxis
                      dataKey="t"
                      tickFormatter={(value) => formatEpochShort(Number(value))}
                      tick={{ fontSize: 11 }}
                    />
                    <YAxis tick={{ fontSize: 11 }} width={40} />
                    <Tooltip
                      labelFormatter={(value) => formatEpochSeconds(Number(value))}
                      formatter={(value: number) => value.toLocaleString()}
                    />
                    <Line type="monotone" dataKey="cash" stroke="#60a5fa" dot={false} />
                  </LineChart>
                </ResponsiveContainer>
              ) : (
                <p className="table-muted">Not enough cash history to chart.</p>
              )}
            </div>
            <table className="detail-table">
            <thead>
              <tr>
                <th>Cash</th>
                <th>Delta</th>
                <th>Source</th>
              </tr>
            </thead>
            <tbody>
              {pagedCashRows.map(({ row, delta }) => {
                const sign = delta && delta > 0 ? "+" : "";
                return (
                  <tr key={`${row.ts}-${row.cash}`}>
                    <td>
                      <div className="cash-cell">
                        <span className="cash-value">{formatNumber(row.cash)}</span>
                        <span className="cash-time">{formatEpochSeconds(row.ts)}</span>
                      </div>
                    </td>
                    <td>{delta === null ? "-" : `${sign}${formatNumber(delta)}`}</td>
                    <td>
                      <span className={`source-badge source-${row.source}`}>{row.source}</span>
                    </td>
                  </tr>
                );
              })}
              {cashRowsWithDelta.length === 0 && (
                <tr>
                  <td colSpan={3} className="table-muted">
                    No cash log entries found.
                  </td>
                </tr>
              )}
            </tbody>
            </table>
            <div className="cash-pagination">
              <div className="cash-page-controls">
                <button
                  className="cash-page-btn"
                  type="button"
                  onClick={() => setCashPage((page) => Math.max(1, page - 1))}
                  disabled={cashPage <= 1}
                >
                  Prev
                </button>
                <span className="table-muted">
                  Page {cashPage} of {totalCashPages}
                </span>
                <button
                  className="cash-page-btn"
                  type="button"
                  onClick={() =>
                    setCashPage((page) => Math.min(totalCashPages, page + 1))
                  }
                  disabled={cashPage >= totalCashPages}
                >
                  Next
                </button>
              </div>
              <label className="cash-page-controls">
                <span className="table-muted">Rows per page</span>
                <select
                  className="cash-page-select"
                  value={cashPageSize}
                  onChange={(event) => setCashPageSize(Number(event.target.value))}
                >
                  {[20, 50, 100, 200].map((size) => (
                    <option key={size} value={size}>
                      {size}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </>
        )}
      </section>

      <section className="panel">
        <div className="panel-header" style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div>
            <p className="muted small">Ownership</p>
            <h3 style={{ margin: 0 }}>Buses & Wraps</h3>
            <p className="muted">Entitlements grouped by bus model.</p>
          </div>
          <label className="entitlement-toggle">
            <input
              type="checkbox"
              checked={showAllEntitlements}
              onChange={(event) => setShowAllEntitlements(event.target.checked)}
            />
            Show all
          </label>
        </div>
        {entitlementsQuery.isLoading && <p className="muted">Loading entitlements...</p>}
        {entitlementsQuery.error && (
          <p className="inline-error">
            Unable to load entitlements: {entitlementsQuery.error.message}
          </p>
        )}
        {!entitlementsQuery.isLoading && !entitlementsQuery.error && (
          <div className="entitlement-stack">
            {visibleEntitlementGroups.map((group) => {
              const bus = group.bus;
              const wraps = group.wraps;
              const isBusUnowned = showAllEntitlements && !(bus.owned || bus.access);
              const ownershipLabel = bus.owned ? "Owned" : bus.access ? "Access" : "No access";
              const ownershipClass = bus.owned
                ? "ownership-owned"
                : bus.access
                  ? "ownership-access"
                  : "ownership-none";
              return (
                <div
                  key={bus.key}
                  className={`entitlement-group${isBusUnowned ? " entitlement-group-muted" : ""}`}
                >
                  <div className="entitlement-header">
                    <div>
                      <div className="entitlement-title">{bus.name}</div>
                      <div className="entitlement-subtitle">{bus.key}</div>
                    </div>
                    <div className="entitlement-meta">
                      <span className={`ownership-badge ${ownershipClass}`}>
                        {ownershipLabel}
                      </span>
                      {bus.lastChangedAt ? (
                        <span className="table-muted">
                          Last changed {formatEpochSeconds(bus.lastChangedAt)}
                        </span>
                      ) : null}
                    </div>
                  </div>
                  {wraps.length > 0 ? (
                    <div className="wrap-list">
                      {wraps.map((wrap) => {
                        const wrapOwnership = wrap.owned
                          ? "Owned"
                          : wrap.access
                            ? "Access"
                            : "No access";
                        const wrapClass = wrap.owned
                          ? "ownership-owned"
                          : wrap.access
                            ? "ownership-access"
                            : "ownership-none";
                        const wrapMuted =
                          (showAllEntitlements && !(wrap.owned || wrap.access)) || isBusUnowned;
                        return (
                          <div
                            key={wrap.key}
                            className={`wrap-row${wrapMuted ? " wrap-row-muted" : ""}`}
                          >
                            <span
                              className={`wrap-name ${
                                wrap.owned || wrap.access ? "" : "ownership-muted"
                              }`}
                            >
                              {wrap.name}
                            </span>
                            <div className="entitlement-meta">
                              <span className={`ownership-badge ${wrapClass}`}>
                                {wrapOwnership}
                              </span>
                              {wrap.lastChangedAt ? (
                                <span className="table-muted">
                                  Last changed {formatEpochSeconds(wrap.lastChangedAt)}
                                </span>
                              ) : null}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : null}
                </div>
              );
            })}
            {visibleEntitlementGroups.length === 0 && (
              <p className="table-muted">No entitlements found.</p>
            )}
          </div>
        )}
      </section>

    </AppShell>
  );
};

export default PlayerDetailPage;
