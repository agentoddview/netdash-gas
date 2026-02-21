const API_BASE =
  import.meta.env.VITE_API_BASE_URL ?? import.meta.env.VITE_API_URL ?? "https://api.netransit.net";

export type RoutePathCaptureStartInput = {
  serverId: string;
  robloxUserId: number;
  routeCode: string;
  vehicle?: string | null;
  note?: string | null;
};

export type RoutePathCapturePoint = {
  lng: number | null;
  lat: number | null;
  mapX: number | null;
  mapY: number | null;
  x: number | null;
  z: number | null;
  ts: number | null;
  speedMph: number | null;
};

export type RoutePathCaptureRecord = {
  id: string;
  status: string;
  serverId: string | null;
  robloxUserId: number | null;
  routeCode: string | null;
  vehicle: string | null;
  note: string | null;
  startedAt: string | null;
  endedAt: string | null;
  pointCount: number;
  points: RoutePathCapturePoint[];
};

export type RoutePathCaptureExport = {
  captureId: string | null;
  routeCode: string | null;
  jsonText: string;
  jsonValue: unknown;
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

const parsePoint = (value: unknown): RoutePathCapturePoint | null => {
  if (!value || typeof value !== "object") return null;
  const row = value as Record<string, unknown>;
  const lng =
    toFiniteNumber(row.lng) ??
    toFiniteNumber(row.lon) ??
    toFiniteNumber(row.longitude) ??
    toFiniteNumber(row.mapLng) ??
    toFiniteNumber(row.map_lng);
  const lat =
    toFiniteNumber(row.lat) ??
    toFiniteNumber(row.latitude) ??
    toFiniteNumber(row.mapLat) ??
    toFiniteNumber(row.map_lat);
  const mapX = toFiniteNumber(row.mapX ?? row.map_x);
  const mapY = toFiniteNumber(row.mapY ?? row.map_y);
  const x = toFiniteNumber(row.x ?? row.worldX ?? row.world_x);
  const z = toFiniteNumber(row.z ?? row.worldZ ?? row.world_z);
  const ts = toFiniteNumber(row.ts ?? row.timestamp);
  const speedMph = toFiniteNumber(row.speedMph ?? row.speed_mph ?? row.speed);
  const hasAnyCoord = lng !== null || lat !== null || mapX !== null || mapY !== null || x !== null || z !== null;
  if (!hasAnyCoord) return null;
  return {
    lng,
    lat,
    mapX,
    mapY,
    x,
    z,
    ts,
    speedMph,
  };
};

const parsePoints = (value: unknown): RoutePathCapturePoint[] => {
  if (!Array.isArray(value)) return [];
  return value.map((entry) => parsePoint(entry)).filter((entry): entry is RoutePathCapturePoint => entry !== null);
};

const parseCaptureRecord = (value: unknown): RoutePathCaptureRecord | null => {
  if (!value || typeof value !== "object") return null;
  const row = value as Record<string, unknown>;
  const id = trimToNull(row.id ?? row.captureId ?? row.capture_id);
  if (!id) return null;
  const points = parsePoints(row.points ?? row.path ?? row.pathPoints ?? row.path_points);
  const activeBoolean = row.active;
  const status =
    trimToNull(row.status ?? row.state) ??
    (activeBoolean === true
      ? "active"
      : activeBoolean === false
        ? "stopped"
        : "unknown");
  const pointCount = toFiniteNumber(row.pointCount ?? row.point_count) ?? points.length;
  return {
    id,
    status,
    serverId: trimToNull(row.serverId ?? row.server_id),
    robloxUserId: toFiniteNumber(row.robloxUserId ?? row.roblox_user_id ?? row.userId ?? row.user_id),
    routeCode: trimToNull(row.routeCode ?? row.route_code),
    vehicle: trimToNull(row.vehicle),
    note: trimToNull(row.note),
    startedAt: trimToNull(row.startedAt ?? row.started_at),
    endedAt: trimToNull(row.endedAt ?? row.ended_at),
    pointCount: Number.isFinite(pointCount) ? Math.max(0, Math.trunc(pointCount)) : 0,
    points,
  };
};

const parseCaptureResponse = (value: unknown): RoutePathCaptureRecord | null => {
  if (!value || typeof value !== "object") return parseCaptureRecord(value);
  const row = value as Record<string, unknown>;
  return (
    parseCaptureRecord(row.capture ?? row.data ?? row.result) ??
    parseCaptureRecord(row)
  );
};

const parseExportResponse = (value: unknown, fallbackText: string): RoutePathCaptureExport => {
  const record = parseCaptureResponse(value);
  const formattedJsonText = JSON.stringify(value, null, 2);
  return {
    captureId: record?.id ?? null,
    routeCode: record?.routeCode ?? null,
    jsonText: formattedJsonText.length > 0 ? formattedJsonText : fallbackText,
    jsonValue: value,
  };
};

const requestJsonOrNull = async (
  path: string,
  init?: RequestInit,
  options?: { allowNotFound?: boolean; allowBadRequest?: boolean }
): Promise<unknown | null> => {
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    credentials: "include",
    cache: "no-store",
    headers: {
      "cache-control": "no-store",
      pragma: "no-cache",
      ...(init?.body ? { "content-type": "application/json" } : {}),
      ...(init?.headers ?? {}),
    },
  });
  if (res.status === 404 && options?.allowNotFound) {
    return null;
  }
  if (res.status === 400 && options?.allowBadRequest) {
    return null;
  }
  if (res.status === 304) {
    const joiner = path.includes("?") ? "&" : "?";
    return requestJsonOrNull(`${path}${joiner}_ts=${Date.now()}`, init, options);
  }
  if (!res.ok) {
    const text = await res.text();
    throw new Error(text || `Request failed with status ${res.status}`);
  }
  const text = await res.text();
  if (!text.trim()) return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new Error("Invalid JSON response");
  }
};

const requestExport = async (captureId: string): Promise<RoutePathCaptureExport> => {
  const res = await fetch(
    `${API_BASE}/admin/route-path-captures/${encodeURIComponent(captureId)}/export`,
    {
      method: "GET",
      credentials: "include",
      cache: "no-store",
      headers: { "cache-control": "no-store", pragma: "no-cache" },
    }
  );
  if (!res.ok) {
    const text = await res.text();
    throw new Error(text || `Request failed with status ${res.status}`);
  }
  const rawText = await res.text();
  if (!rawText.trim()) {
    throw new Error("Empty export payload");
  }
  let parsed: unknown = null;
  try {
    parsed = JSON.parse(rawText) as unknown;
  } catch {
    parsed = null;
  }
  if (parsed !== null) {
    return parseExportResponse(parsed, rawText);
  }
  return {
    captureId,
    routeCode: null,
    jsonText: rawText,
    jsonValue: rawText,
  };
};

export const isRoutePathCaptureActive = (capture: RoutePathCaptureRecord | null | undefined): boolean => {
  if (!capture) return false;
  const status = capture.status.trim().toLowerCase();
  if (status.length === 0) return false;
  return status === "active" || status === "running" || status === "recording" || status === "open";
};

export const startRoutePathCapture = async (
  input: RoutePathCaptureStartInput
): Promise<RoutePathCaptureRecord> => {
  const payload = {
    serverId: input.serverId.trim(),
    server_id: input.serverId.trim(),
    robloxUserId: Math.trunc(input.robloxUserId),
    roblox_user_id: Math.trunc(input.robloxUserId),
    routeCode: input.routeCode.trim(),
    route_code: input.routeCode.trim(),
    vehicle: trimToNull(input.vehicle),
    note: trimToNull(input.note),
  };
  if (!payload.serverId || !payload.routeCode || !Number.isFinite(payload.robloxUserId)) {
    throw new Error("Missing required start capture fields");
  }
  const data = await requestJsonOrNull("/admin/route-path-captures/start", {
    method: "POST",
    body: JSON.stringify(payload),
  });
  const parsed = parseCaptureResponse(data);
  if (!parsed) {
    throw new Error("Capture start succeeded but response did not include capture metadata");
  }
  return parsed;
};

export const getRoutePathCapture = async (captureId: string): Promise<RoutePathCaptureRecord | null> => {
  const trimmed = captureId.trim();
  if (!trimmed) return null;
  const data = await requestJsonOrNull(`/admin/route-path-captures/${encodeURIComponent(trimmed)}`, undefined, {
    allowNotFound: true,
  });
  if (data === null) return null;
  return parseCaptureResponse(data);
};

export const getActiveRoutePathCapture = async (
  serverId: string | null,
  robloxUserId?: number | null
): Promise<RoutePathCaptureRecord | null> => {
  const trimmedServer = typeof serverId === "string" ? serverId.trim() : "";
  if (!trimmedServer) return null;
  const userId =
    typeof robloxUserId === "number" && Number.isFinite(robloxUserId) && robloxUserId > 0
      ? Math.trunc(robloxUserId)
      : null;
  const params = new URLSearchParams({ serverId: trimmedServer });
  if (userId !== null) {
    params.set("robloxUserId", String(userId));
    params.set("roblox_user_id", String(userId));
  }
  const data = await requestJsonOrNull(
    `/admin/route-path-captures/active?${params.toString()}`,
    undefined,
    {
      allowNotFound: true,
      allowBadRequest: true,
    }
  );
  if (data === null) return null;
  return parseCaptureResponse(data);
};

export const stopRoutePathCapture = async (captureId: string): Promise<RoutePathCaptureRecord | null> => {
  const trimmed = captureId.trim();
  if (!trimmed) return null;
  const data = await requestJsonOrNull(
    `/admin/route-path-captures/${encodeURIComponent(trimmed)}/stop`,
    { method: "POST" },
    { allowNotFound: true }
  );
  if (data === null) return null;
  return parseCaptureResponse(data);
};

export const exportRoutePathCapture = async (captureId: string): Promise<RoutePathCaptureExport> => {
  const trimmed = captureId.trim();
  if (!trimmed) {
    throw new Error("Capture id is required for export");
  }
  return requestExport(trimmed);
};
