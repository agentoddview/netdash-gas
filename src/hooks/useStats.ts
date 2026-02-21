import { useEffect, useRef, useState } from "react";

const API_BASE = import.meta.env.VITE_API_BASE_URL ?? import.meta.env.VITE_API_URL;

export type StatsOverview = {
  onlinePeak: number;
  onlineAverage: number;
  uniquePlayers: number;
  totalMiles: number;
  serversOnlinePeak: number;
  serversOnlineAverage: number;
  roleBreakdown: {
    [role: string]: {
      count: number;
      share: number;
    };
  };
};

export type StatsTimeseriesPoint = {
  t: string;
  value: number;
  byRole?: Record<string, number>;
};

export type StatsTimeseries = {
  metric: "players_online" | "servers_online" | "role_online";
  from: string;
  to: string;
  intervalSeconds: number;
  points: StatsTimeseriesPoint[];
};

export type PlayerLeaderboardRow = {
  robloxUserId: number;
  username: string;
  displayName?: string | null;
  role: string | null;
  miles?: number | null;
  cash?: number | null;
  vehicle?: string | number | null;
  speed?: number | null;
  routeCode?: string | null;
  currentStopCode?: string | null;
  nextStop?: string | null;
  stopsServed?: number | null;
  freedriveEnabled?: boolean | null;
  timeOnlineSeconds: number;
  sessions: number;
};

export type PlayerLeaderboardResponse = {
  metric: "miles" | "cash" | "time_online" | "sessions";
  from: string;
  to: string;
  rows: PlayerLeaderboardRow[];
};

export type ServerLeaderboardRow = {
  serverId: string;
  placeId: number | null;
  name: string;
  peakPlayers: number;
  averagePlayers: number;
  sessions: number;
  totalMiles: number;
};

export type ServerLeaderboardResponse = {
  from: string;
  to: string;
  rows: ServerLeaderboardRow[];
};

type OverviewParams = {
  from?: string;
  to?: string;
  serverId?: string | null;
  role?: string | null;
};

type TimeseriesParams = {
  metric: "players_online" | "servers_online" | "role_online";
  from?: string;
  to?: string;
  serverId?: string | null;
  role?: string | null;
  intervalSeconds?: number;
};

type LeaderboardParams = {
  kind: "players" | "servers";
  metric?: "miles" | "cash" | "time_online" | "sessions";
  from?: string;
  to?: string;
  role?: string | null;
  serverId?: string | null;
  limit?: number;
};

type HookResult<T> = {
  data: T | null;
  loading: boolean;
  error: string | null;
};

const buildQueryString = (params: Record<string, string | number | null | undefined>): string => {
  const searchParams = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value === undefined || value === null || value === "") return;
    searchParams.set(key, String(value));
  });
  const query = searchParams.toString();
  return query ? `?${query}` : "";
};

export function useStatsOverview(params: OverviewParams): HookResult<StatsOverview> {
  const { from, to, serverId, role } = params;
  const [data, setData] = useState<StatsOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const isMounted = useRef(true);

  useEffect(() => {
    return () => {
      isMounted.current = false;
    };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const fetchData = async () => {
      setLoading(true);
      setError(null);
      const query = buildQueryString({ from, to, serverId, role });
      try {
        const res = await fetch(`${API_BASE}/stats/overview${query}`, {
          signal: controller.signal,
          credentials: "include",
        });
        if (!res.ok) {
          const text = await res.text();
          throw new Error(text || `Failed to load overview (${res.status})`);
        }
        const json = (await res.json()) as StatsOverview;
        if (controller.signal.aborted || !isMounted.current) return;
        setData(json);
      } catch (err) {
        if (controller.signal.aborted || !isMounted.current) return;
        setError(err instanceof Error ? err.message : "Failed to load overview");
      } finally {
        if (controller.signal.aborted || !isMounted.current) return;
        setLoading(false);
      }
    };

    void fetchData();
    return () => controller.abort();
  }, [from, to, serverId, role]);

  return { data, loading, error };
}

export function useStatsTimeseries(params: TimeseriesParams): HookResult<StatsTimeseries> {
  const { metric, from, to, serverId, role, intervalSeconds } = params;
  const [data, setData] = useState<StatsTimeseries | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const isMounted = useRef(true);

  useEffect(() => {
    return () => {
      isMounted.current = false;
    };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const fetchData = async () => {
      setLoading(true);
      setError(null);
      const query = buildQueryString({ metric, from, to, serverId, role, intervalSeconds });
      try {
        const res = await fetch(`${API_BASE}/stats/timeseries${query}`, {
          signal: controller.signal,
          credentials: "include",
        });
        if (!res.ok) {
          const text = await res.text();
          throw new Error(text || `Failed to load ${metric} timeseries (${res.status})`);
        }
        const json = (await res.json()) as StatsTimeseries;
        if (controller.signal.aborted || !isMounted.current) return;
        setData(json);
      } catch (err) {
        if (controller.signal.aborted || !isMounted.current) return;
        setError(
          err instanceof Error ? err.message : `Failed to load ${metric} timeseries`
        );
      } finally {
        if (controller.signal.aborted || !isMounted.current) return;
        setLoading(false);
      }
    };

    void fetchData();
    return () => controller.abort();
  }, [metric, from, to, serverId, role, intervalSeconds]);

  return { data, loading, error };
}

export function useStatsLeaderboard(
  params: LeaderboardParams & { kind: "players" }
): HookResult<PlayerLeaderboardResponse>;
export function useStatsLeaderboard(
  params: LeaderboardParams & { kind: "servers" }
): HookResult<ServerLeaderboardResponse>;
export function useStatsLeaderboard(
  params: LeaderboardParams
): HookResult<PlayerLeaderboardResponse | ServerLeaderboardResponse> {
  const { kind, metric, from, to, role, serverId, limit } = params;
  const [data, setData] = useState<PlayerLeaderboardResponse | ServerLeaderboardResponse | null>(
    null
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const isMounted = useRef(true);

  useEffect(() => {
    return () => {
      isMounted.current = false;
    };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const fetchData = async () => {
      setLoading(true);
      setError(null);
      const path =
        kind === "servers" ? "/stats/leaderboard/servers" : "/stats/leaderboard/players";
      const searchParams = new URLSearchParams();
      if (metric) searchParams.set("metric", metric);
      if (from) searchParams.set("from", from);
      if (to) searchParams.set("to", to);
      if (role) searchParams.set("role", role);
      if (serverId) searchParams.set("serverId", serverId);
      if (typeof limit === "number") searchParams.set("limit", String(limit));
      const query = searchParams.toString();
      const url = `${API_BASE}${path}${query ? `?${query}` : ""}`;
      try {
        const res = await fetch(url, {
          signal: controller.signal,
          credentials: "include",
        });
        if (!res.ok) {
          const text = await res.text();
          throw new Error(text || `Failed to load ${kind} leaderboard (${res.status})`);
        }
        const json = (await res.json()) as
          | PlayerLeaderboardResponse
          | ServerLeaderboardResponse;
        if (controller.signal.aborted || !isMounted.current) return;
        setData(json);
      } catch (err) {
        if (controller.signal.aborted || !isMounted.current) return;
        setError(
          err instanceof Error ? err.message : `Failed to load ${kind} leaderboard`
        );
      } finally {
        if (controller.signal.aborted || !isMounted.current) return;
        setLoading(false);
      }
    };

    void fetchData();
    return () => controller.abort();
  }, [kind, metric, from, to, role, serverId, limit]);

  return { data, loading, error };
}
