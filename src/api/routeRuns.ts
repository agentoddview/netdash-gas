const API_BASE =
  import.meta.env.VITE_API_BASE_URL ?? import.meta.env.VITE_API_URL ?? "https://api.netransit.net";

export type RouteRunPoint = {
  mapX?: number | null;
  mapY?: number | null;
  x?: number | null;
  z?: number | null;
  ts?: number | null;
  speedMph?: number | null;
};

export type RouteRunSummary = {
  id: string;
  game_slug?: string | null;
  session_id?: number | null;
  route_code: string | null;
  vehicle: string | null;
  started_at: string | null;
  ended_at: string | null;
  duration_s: number | null;
  point_count: number | null;
};

export type RouteRunDetail = RouteRunSummary & {
  user_id: number | null;
  server_id: string | null;
  currentStop: string | null;
  nextStop: string | null;
  points: RouteRunPoint[];
};

export type CurrentRunTrailState = "free-drive" | "routed" | "hidden";

export type CurrentRunSelection = {
  state: CurrentRunTrailState;
  activeRouteRunId: string | null;
  selectedRouteRunId: string | null;
};

const fetchJson = async <T>(url: string): Promise<T> => {
  const res = await fetch(url, {
    credentials: "include",
    cache: "no-store",
    headers: { "cache-control": "no-store", pragma: "no-cache" },
  });
  if (res.status === 404) {
    return null as T;
  }
  if (res.status === 304) {
    const cacheBuster = url.includes("?") ? "&" : "?";
    const retryUrl = `${url}${cacheBuster}_ts=${Date.now()}`;
    const retry = await fetch(retryUrl, {
      credentials: "include",
      cache: "no-store",
      headers: { "cache-control": "no-store", pragma: "no-cache" },
    });
    if (retry.status === 404) {
      return null as T;
    }
    if (!retry.ok) {
      const text = await retry.text();
      throw new Error(text || `Request failed with status ${retry.status}`);
    }
    const retryText = await retry.text();
    if (!retryText) {
      throw new Error("Empty response");
    }
    try {
      return JSON.parse(retryText) as T;
    } catch {
      throw new Error("Invalid JSON response");
    }
  }
  if (!res.ok) {
    const text = await res.text();
    throw new Error(text || `Request failed with status ${res.status}`);
  }
  const text = await res.text();
  if (!text) {
    throw new Error("Empty response");
  }
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new Error("Invalid JSON response");
  }
};

const toFiniteNumber = (value: unknown): number | null => {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim().length > 0) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
};

const toNullableString = (value: unknown): string | null => {
  if (typeof value === "string") {
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : null;
  }
  if (typeof value === "number" && Number.isFinite(value)) {
    return String(value);
  }
  return null;
};

const parsePoint = (value: unknown): RouteRunPoint | null => {
  if (!value || typeof value !== "object") return null;
  const row = value as Record<string, unknown>;
  const mapX = toFiniteNumber(row.mapX ?? row.map_x);
  const mapY = toFiniteNumber(row.mapY ?? row.map_y);
  const x = toFiniteNumber(row.x ?? row.worldX ?? row.world_x);
  const z = toFiniteNumber(row.z ?? row.worldZ ?? row.world_z);
  const ts = toFiniteNumber(row.ts ?? row.timestamp);
  const speedMph = toFiniteNumber(row.speedMph ?? row.speed_mph ?? row.speed);
  if (
    mapX === null &&
    mapY === null &&
    x === null &&
    z === null &&
    ts === null &&
    speedMph === null
  ) {
    return null;
  }
  return {
    mapX,
    mapY,
    x,
    z,
    ts,
    speedMph,
  };
};

const parsePoints = (value: unknown): RouteRunPoint[] => {
  if (!Array.isArray(value)) return [];
  return value.map(parsePoint).filter((point): point is RouteRunPoint => point !== null);
};

export const parseRouteRunLike = (value: unknown): RouteRunDetail | null => {
  if (!value || typeof value !== "object") return null;
  const row = value as Record<string, unknown>;
  const idRaw = row.id ?? row.runId ?? row.run_id;
  const id = toNullableString(idRaw);
  if (!id) return null;

  const pointsValue = row.points ?? row.track_points ?? row.path_points ?? [];
  const points = parsePoints(pointsValue);

  return {
    id,
    game_slug: toNullableString(row.game_slug ?? row.gameSlug),
    session_id: toFiniteNumber(row.session_id ?? row.sessionId),
    route_code: toNullableString(row.route_code ?? row.routeCode),
    vehicle: toNullableString(row.vehicle),
    started_at: toNullableString(row.started_at ?? row.startedAt),
    ended_at: toNullableString(row.ended_at ?? row.endedAt),
    duration_s: toFiniteNumber(row.duration_s ?? row.durationS),
    point_count: toFiniteNumber(row.point_count ?? row.pointCount) ?? points.length,
    user_id: toFiniteNumber(row.user_id ?? row.userId),
    server_id: toNullableString(row.server_id ?? row.serverId),
    currentStop: toNullableString(row.currentStop ?? row.current_stop),
    nextStop: toNullableString(row.nextStop ?? row.next_stop),
    points,
  };
};

const parseCurrentRunResponse = (value: unknown): RouteRunDetail | null => {
  if (!value) return null;
  if (value && typeof value === "object") {
    const row = value as Record<string, unknown>;
    if (row.run) {
      const nested = parseRouteRunLike(row.run);
      if (nested) {
        if (!nested.points.length) {
          nested.points = parsePoints(row.points ?? row.track_points);
        }
        return nested;
      }
    }
    const direct = parseRouteRunLike(row);
    if (direct) return direct;
  }
  return null;
};

const parseRouteRunsList = (value: unknown): RouteRunSummary[] => {
  const list = Array.isArray(value)
    ? value
    : value && typeof value === "object"
      ? (value as { runs?: unknown; data?: unknown }).runs ??
        (value as { runs?: unknown; data?: unknown }).data
      : [];
  if (!Array.isArray(list)) return [];
  return list
    .map((entry) => parseRouteRunLike(entry))
    .filter((run): run is RouteRunDetail => run !== null)
    .map((run) => ({
      id: run.id,
      game_slug: run.game_slug ?? null,
      session_id: run.session_id ?? null,
      route_code: run.route_code,
      vehicle: run.vehicle,
      started_at: run.started_at,
      ended_at: run.ended_at,
      duration_s: run.duration_s,
      point_count: run.point_count,
    }));
};

const normalizeRouteCode = (
  value: string | number | null | undefined
): string | null => {
  if (typeof value === "number" && Number.isFinite(value)) {
    return String(value);
  }
  if (typeof value === "string") {
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : null;
  }
  return null;
};

export const isValidVehicle = (vehicle: string | null | undefined): boolean => {
  if (typeof vehicle !== "string") return false;
  const trimmed = vehicle.trim();
  if (trimmed.length === 0) return false;
  if (trimmed === "N/A") return false;
  if (trimmed === "Not in Vehicle") return false;
  return true;
};

export const isFreeDriveRouteCode = (
  routeCode: string | number | null | undefined
): boolean => {
  const normalized = normalizeRouteCode(routeCode);
  if (!normalized) return false;
  return normalized === "0";
};

export const isRoutedRouteCode = (
  routeCode: string | number | null | undefined
): boolean => {
  const normalized = normalizeRouteCode(routeCode);
  if (!normalized) return false;
  if (normalized === "0") return false;
  if (normalized === "N/A") return false;
  return true;
};

export const shouldIncludeRunInRouteRunsList = (run: {
  route_code: string | null;
  vehicle: string | null;
}): boolean => {
  return isRoutedRouteCode(run.route_code) && isValidVehicle(run.vehicle);
};

export const resolveCurrentRunSelection = (
  currentRun: RouteRunDetail | null | undefined
): CurrentRunSelection => {
  if (!currentRun || !isValidVehicle(currentRun.vehicle)) {
    return {
      state: "hidden",
      activeRouteRunId: null,
      selectedRouteRunId: null,
    };
  }
  if (isFreeDriveRouteCode(currentRun.route_code)) {
    return {
      state: "free-drive",
      activeRouteRunId: currentRun.id,
      selectedRouteRunId: null,
    };
  }
  if (isRoutedRouteCode(currentRun.route_code)) {
    return {
      state: "routed",
      activeRouteRunId: currentRun.id,
      selectedRouteRunId: currentRun.id,
    };
  }
  return {
    state: "hidden",
    activeRouteRunId: null,
    selectedRouteRunId: null,
  };
};

export const getCurrentRouteRun = async (
  serverId: string,
  userId: number,
  gameSlug?: string
): Promise<RouteRunDetail | null> => {
  const params = new URLSearchParams({ serverId });
  if (gameSlug) params.set("game", gameSlug);
  const url = `${API_BASE}/players/${userId}/route-run/current?${params.toString()}`;
  const data = await fetchJson<unknown>(url);
  return parseCurrentRunResponse(data);
};

export const getRouteRuns = async (
  serverId: string,
  userId: number,
  hours = 24,
  gameSlug?: string
): Promise<RouteRunSummary[]> => {
  const params = new URLSearchParams({
    serverId,
    hours: String(hours),
  });
  if (gameSlug) params.set("game", gameSlug);
  const url = `${API_BASE}/players/${userId}/route-runs?${params.toString()}`;
  const data = await fetchJson<unknown>(url);
  return parseRouteRunsList(data);
};

export const getRouteRun = async (runId: string): Promise<RouteRunDetail | null> => {
  const url = `${API_BASE}/route-runs/${encodeURIComponent(runId)}`;
  const data = await fetchJson<unknown>(url);
  return parseCurrentRunResponse(data);
};
