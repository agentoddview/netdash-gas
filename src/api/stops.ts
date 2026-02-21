const API_BASE =
  import.meta.env.VITE_API_BASE_URL ?? import.meta.env.VITE_API_URL ?? "https://api.netransit.net";

export type StopLookupItem = {
  stopName: string;
  routeCodes: string[];
};

export type StopRouteInfo = {
  routeCode: string;
  routeTitle: string | null;
};

export type StopDetails = {
  stopName: string;
  routes: StopRouteInfo[];
};

export type StopBusInfo = {
  userId: number;
  username: string;
  displayName: string | null;
  routeCode: string;
  routeTitle: string | null;
  stopsAway: number | null;
  serverId: string | null;
  vehicle: string | null;
  currentStop: string | null;
  nextStop: string | null;
};

type RouteLikeRecord = {
  routeCode?: unknown;
  route_code?: unknown;
  code?: unknown;
  route?: unknown;
  routeTitle?: unknown;
  route_title?: unknown;
  title?: unknown;
  name?: unknown;
};

type StopLikeRecord = {
  stopName?: unknown;
  stop_name?: unknown;
  name?: unknown;
  stop?: unknown;
  routes?: unknown;
  routeCodes?: unknown;
  route_codes?: unknown;
};

const trimToNull = (value: unknown): string | null => {
  if (typeof value === "string") {
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : null;
  }
  if (typeof value === "number" && Number.isFinite(value)) {
    return String(value);
  }
  return null;
};

const toFiniteNumber = (value: unknown): number | null => {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim().length > 0) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
};

const fetchJsonOrNull = async (url: string): Promise<unknown | null> => {
  const res = await fetch(url, {
    credentials: "include",
    cache: "no-store",
    headers: { "cache-control": "no-store", pragma: "no-cache" },
  });
  if (res.status === 404) return null;
  if (res.status === 304) {
    const cacheBuster = url.includes("?") ? "&" : "?";
    return fetchJsonOrNull(`${url}${cacheBuster}_ts=${Date.now()}`);
  }
  if (!res.ok) {
    const text = await res.text();
    throw new Error(text || `Request failed with status ${res.status}`);
  }
  const text = await res.text();
  if (!text) return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new Error("Invalid JSON response");
  }
};

const parseRoute = (value: unknown): StopRouteInfo | null => {
  const direct = trimToNull(value);
  if (direct) {
    return { routeCode: direct, routeTitle: null };
  }
  if (!value || typeof value !== "object") return null;
  const row = value as RouteLikeRecord;
  const routeCode =
    trimToNull(row.routeCode) ??
    trimToNull(row.route_code) ??
    trimToNull(row.code) ??
    trimToNull(row.route);
  if (!routeCode) return null;
  const routeTitle =
    trimToNull(row.routeTitle) ??
    trimToNull(row.route_title) ??
    trimToNull(row.title) ??
    trimToNull(row.name);
  return { routeCode, routeTitle };
};

const parseRoutes = (value: unknown): StopRouteInfo[] => {
  if (Array.isArray(value)) {
    return value
      .map((entry) => parseRoute(entry))
      .filter((entry): entry is StopRouteInfo => entry !== null);
  }
  if (typeof value === "string") {
    return value
      .split(",")
      .map((part) => part.trim())
      .filter((part) => part.length > 0)
      .map((routeCode) => ({ routeCode, routeTitle: null }));
  }
  return [];
};

const dedupeRoutes = (routes: StopRouteInfo[]): StopRouteInfo[] => {
  const routeByCode = new Map<string, StopRouteInfo>();
  routes.forEach((route) => {
    const existing = routeByCode.get(route.routeCode);
    if (!existing) {
      routeByCode.set(route.routeCode, route);
      return;
    }
    if (!existing.routeTitle && route.routeTitle) {
      routeByCode.set(route.routeCode, route);
    }
  });
  return Array.from(routeByCode.values());
};

const parseLookupEntry = (value: unknown): StopLookupItem | null => {
  const direct = trimToNull(value);
  if (direct) {
    return { stopName: direct, routeCodes: [] };
  }
  if (!value || typeof value !== "object") return null;
  const row = value as StopLikeRecord;
  const stopName =
    trimToNull(row.stopName) ??
    trimToNull(row.stop_name) ??
    trimToNull(row.name) ??
    trimToNull(row.stop);
  if (!stopName) return null;
  const parsedRoutes = dedupeRoutes(parseRoutes(row.routes ?? row.routeCodes ?? row.route_codes));
  return {
    stopName,
    routeCodes: parsedRoutes.map((route) => route.routeCode),
  };
};

const parseLookupList = (value: unknown): StopLookupItem[] => {
  const list = Array.isArray(value)
    ? value
    : value && typeof value === "object"
      ? (value as { results?: unknown; stops?: unknown; data?: unknown }).results ??
        (value as { results?: unknown; stops?: unknown; data?: unknown }).stops ??
        (value as { results?: unknown; stops?: unknown; data?: unknown }).data
      : [];
  if (!Array.isArray(list)) return [];
  const parsed = list
    .map((entry) => parseLookupEntry(entry))
    .filter((entry): entry is StopLookupItem => entry !== null);
  const byStopName = new Map<string, StopLookupItem>();
  parsed.forEach((entry) => {
    const existing = byStopName.get(entry.stopName);
    if (!existing) {
      byStopName.set(entry.stopName, entry);
      return;
    }
    const routes = new Set([...existing.routeCodes, ...entry.routeCodes]);
    byStopName.set(entry.stopName, { stopName: entry.stopName, routeCodes: Array.from(routes) });
  });
  return Array.from(byStopName.values());
};

const parseStopDetailsResponse = (value: unknown, requestedStopName: string): StopDetails => {
  const fallback: StopDetails = { stopName: requestedStopName, routes: [] };
  if (!value || typeof value !== "object") return fallback;
  const row = value as StopLikeRecord & { details?: unknown };
  const stopName =
    trimToNull(row.stopName) ??
    trimToNull(row.stop_name) ??
    trimToNull(row.name) ??
    trimToNull(row.stop) ??
    requestedStopName;
  const directRoutes = parseRoutes(row.routes ?? row.routeCodes ?? row.route_codes);
  const nestedRoutes =
    row.details && typeof row.details === "object"
      ? parseRoutes((row.details as StopLikeRecord).routes)
      : [];
  return {
    stopName,
    routes: dedupeRoutes([...directRoutes, ...nestedRoutes]),
  };
};

const parseStopBusEntry = (value: unknown): StopBusInfo | null => {
  if (!value || typeof value !== "object") return null;
  const row = value as Record<string, unknown>;
  const userId =
    toFiniteNumber(row.userId ?? row.user_id ?? row.robloxUserId ?? row.roblox_user_id ?? row.playerId) ?? null;
  if (userId === null) return null;
  const username = trimToNull(row.username ?? row.userName ?? row.name) ?? `User ${Math.trunc(userId)}`;
  const displayName = trimToNull(row.displayName ?? row.display_name);
  const routeFromObject = parseRoute(row.route);
  const routeCode =
    trimToNull(row.routeCode ?? row.route_code) ??
    routeFromObject?.routeCode ??
    "Unknown";
  const routeTitle =
    trimToNull(row.routeTitle ?? row.route_title ?? row.routeName ?? row.route_name) ??
    routeFromObject?.routeTitle ??
    null;
  const stopsAway =
    toFiniteNumber(row.stopsAway ?? row.stops_away ?? row.stopDistance ?? row.stop_distance);
  return {
    userId: Math.trunc(userId),
    username,
    displayName,
    routeCode,
    routeTitle,
    stopsAway,
    serverId: trimToNull(row.serverId ?? row.server_id),
    vehicle: trimToNull(row.vehicle ?? row.bus),
    currentStop: trimToNull(row.currentStop ?? row.current_stop ?? row.currentStopCode),
    nextStop: trimToNull(row.nextStop ?? row.next_stop),
  };
};

const parseStopBusesResponse = (value: unknown): StopBusInfo[] => {
  const list = Array.isArray(value)
    ? value
    : value && typeof value === "object"
      ? (value as { buses?: unknown; players?: unknown; data?: unknown }).buses ??
        (value as { buses?: unknown; players?: unknown; data?: unknown }).players ??
        (value as { buses?: unknown; players?: unknown; data?: unknown }).data
      : [];
  if (!Array.isArray(list)) return [];
  return list
    .map((entry) => parseStopBusEntry(entry))
    .filter((entry): entry is StopBusInfo => entry !== null);
};

export const getStopLookup = async (query: string): Promise<StopLookupItem[]> => {
  const trimmed = query.trim();
  if (!trimmed) return [];
  const url = `${API_BASE}/stops/lookup?q=${encodeURIComponent(trimmed)}`;
  const data = await fetchJsonOrNull(url);
  if (data === null) return [];
  return parseLookupList(data);
};

export const getStopDetails = async (stopName: string): Promise<StopDetails | null> => {
  const trimmed = stopName.trim();
  if (!trimmed) return null;
  const url = `${API_BASE}/stops/${encodeURIComponent(trimmed)}`;
  const data = await fetchJsonOrNull(url);
  if (data === null) {
    return { stopName: trimmed, routes: [] };
  }
  return parseStopDetailsResponse(data, trimmed);
};

export const getStopBuses = async (
  stopName: string,
  serverId: string
): Promise<StopBusInfo[]> => {
  const trimmedStopName = stopName.trim();
  const trimmedServerId = serverId.trim();
  if (!trimmedStopName || !trimmedServerId) return [];
  const params = new URLSearchParams({ serverId: trimmedServerId });
  const url = `${API_BASE}/stops/${encodeURIComponent(trimmedStopName)}/buses?${params.toString()}`;
  const data = await fetchJsonOrNull(url);
  if (data === null) return [];
  return parseStopBusesResponse(data);
};

