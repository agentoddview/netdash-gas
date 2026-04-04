import {
  worldToLngLat,
  worldToMapXY,
  type MapExtent,
  type WorldToMapLinear,
  type WorldBounds,
} from "./coords";

export type RoutePathPointNormalized = {
  mapX: number;
  mapY: number;
};

export type RoutePathPointWorld = {
  worldX: number;
  worldZ: number;
};

type RoutePathPointLngLat = {
  lng: number;
  lat: number;
};

type RouteGuidanceParsedPoint =
  | ({ kind: "normalized" } & RoutePathPointNormalized)
  | ({ kind: "world" } & RoutePathPointWorld)
  | ({ kind: "lnglat" } & RoutePathPointLngLat);

export type RouteGuidanceResolvedPoint = {
  mapXY: [number, number] | null;
  lngLat: [number, number];
};

export type LoadedRouteGuidancePath = {
  routeCode: string;
  sourcePath: string;
  points: RouteGuidanceResolvedPoint[];
};

type CachedParsedRoutePath = {
  routeCode: string;
  sourcePath: string;
  points: RouteGuidanceParsedPoint[];
};

type RouteGuidanceLoadOptions = {
  extent?: MapExtent | null;
  linear?: WorldToMapLinear | null;
  fallbackBounds?: WorldBounds | null;
  routePathAssetPath?: string | null;
};

const routePathModules = import.meta.glob("../assets/*/*.json", {
  eager: true,
}) as Record<string, unknown>;

const parsedRouteCache = new Map<string, CachedParsedRoutePath | null>();
const warnedMissingRouteCodes = new Set<string>();
const warnedInvalidRouteCodes = new Set<string>();

const toFiniteNumber = (value: unknown): number | null => {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim().length > 0) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
};

const normalizeRouteCode = (value: string): string => value.trim();

const extractModulePayload = (moduleValue: unknown): unknown => {
  if (!moduleValue || typeof moduleValue !== "object") return moduleValue;
  if ("default" in (moduleValue as Record<string, unknown>)) {
    return (moduleValue as { default: unknown }).default;
  }
  return moduleValue;
};

const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const resolveRoutePathModuleKey = (
  routeCode: string,
  routePathAssetPath?: string | null
): string | null => {
  const normalizedRouteCode = normalizeRouteCode(routeCode);
  if (!normalizedRouteCode) return null;
  const escapedRouteCode = escapeRegExp(normalizedRouteCode);
  const wordRegex = new RegExp(`(^|[^0-9A-Za-z])${escapedRouteCode}([^0-9A-Za-z]|$)`, "i");
  const exactUnderscoreRegex = new RegExp(`_${escapedRouteCode}_`, "i");
  const candidateKeys = Object.keys(routePathModules).filter((key) => {
    if (!routePathAssetPath) return true;
    return key.includes(`/${routePathAssetPath}/`);
  });
  const scored = candidateKeys
    .map((key) => {
      const fileName = key.split("/").pop() ?? key;
      const bareName = fileName.replace(/\.json$/i, "");
      let score = 0;
      if (exactUnderscoreRegex.test(bareName)) score += 100;
      if (wordRegex.test(bareName)) score += 70;
      if (bareName === normalizedRouteCode) score += 120;
      if (bareName.startsWith(`${normalizedRouteCode}_`) || bareName.endsWith(`_${normalizedRouteCode}`)) {
        score += 95;
      }
      if (bareName.includes(normalizedRouteCode)) score += 20;
      return {
        key,
        score,
        nameLength: bareName.length,
      };
    })
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score || a.nameLength - b.nameLength || a.key.localeCompare(b.key));

  return scored[0]?.key ?? null;
};

const parseRootPoints = (rawValue: unknown): unknown[] => {
  if (Array.isArray(rawValue)) return rawValue;
  if (!rawValue || typeof rawValue !== "object") return [];
  const row = rawValue as Record<string, unknown>;
  const candidates = [
    row.points,
    row.path,
    row.pathPoints,
    row.path_points,
    row.track,
    row.trackPoints,
    row.track_points,
    row.data,
  ];
  for (const candidate of candidates) {
    if (Array.isArray(candidate)) return candidate;
  }
  return [];
};

const parsePoint = (rawPoint: unknown): RouteGuidanceParsedPoint | null => {
  if (!rawPoint || typeof rawPoint !== "object") return null;
  const row = rawPoint as Record<string, unknown>;

  const mapX = toFiniteNumber(row.mapX ?? row.map_x);
  const mapY = toFiniteNumber(row.mapY ?? row.map_y);
  if (mapX !== null && mapY !== null) {
    return { kind: "normalized", mapX, mapY };
  }

  const worldX = toFiniteNumber(row.worldX ?? row.world_x ?? row.x);
  const worldZ = toFiniteNumber(row.worldZ ?? row.world_z ?? row.z);
  if (worldX !== null && worldZ !== null) {
    return { kind: "world", worldX, worldZ };
  }

  const lng = toFiniteNumber(row.lng ?? row.lon ?? row.longitude);
  const lat = toFiniteNumber(row.lat ?? row.latitude);
  if (lng !== null && lat !== null) {
    return { kind: "lnglat", lng, lat };
  }

  return null;
};

const isValidLngLat = (lng: number, lat: number) =>
  Number.isFinite(lng) &&
  Number.isFinite(lat) &&
  lng >= -180 &&
  lng <= 180 &&
  lat >= -90 &&
  lat <= 90;

const isValidMapXY = (mapX: number, mapY: number) =>
  Number.isFinite(mapX) &&
  Number.isFinite(mapY) &&
  mapX >= -0.25 &&
  mapX <= 1.25 &&
  mapY >= -0.25 &&
  mapY <= 1.25;

const dedupeSequential = (points: RouteGuidanceResolvedPoint[]): RouteGuidanceResolvedPoint[] => {
  if (points.length <= 1) return points;
  const deduped: RouteGuidanceResolvedPoint[] = [];
  for (const point of points) {
    const previous = deduped[deduped.length - 1];
    if (!previous) {
      deduped.push(point);
      continue;
    }
    if (previous.lngLat[0] === point.lngLat[0] && previous.lngLat[1] === point.lngLat[1]) {
      continue;
    }
    deduped.push(point);
  }
  return deduped;
};

const resolveParsedRoute = (
  routeCode: string,
  routePathAssetPath?: string | null
): CachedParsedRoutePath | null => {
  const normalizedRouteCode = normalizeRouteCode(routeCode);
  if (!normalizedRouteCode) return null;
  const cacheKey = `${routePathAssetPath || "default"}:${normalizedRouteCode}`;
  const cached = parsedRouteCache.get(cacheKey);
  if (cached !== undefined) return cached;

  const moduleKey = resolveRoutePathModuleKey(
    normalizedRouteCode,
    routePathAssetPath
  );
  if (!moduleKey) {
    if (import.meta.env.DEV && !warnedMissingRouteCodes.has(normalizedRouteCode)) {
      warnedMissingRouteCodes.add(normalizedRouteCode);
      console.warn("[guidance] missing route path file", {
        routeCode: normalizedRouteCode,
      });
    }
    parsedRouteCache.set(cacheKey, null);
    return null;
  }

  const modulePayload = extractModulePayload(routePathModules[moduleKey]);
  const parsedPoints = parseRootPoints(modulePayload)
    .map((rawPoint) => parsePoint(rawPoint))
    .filter((point): point is RouteGuidanceParsedPoint => point !== null);

  if (parsedPoints.length < 2) {
    if (import.meta.env.DEV && !warnedInvalidRouteCodes.has(`${normalizedRouteCode}:${moduleKey}`)) {
      warnedInvalidRouteCodes.add(`${normalizedRouteCode}:${moduleKey}`);
      console.warn("[guidance] invalid route path points", {
        routeCode: normalizedRouteCode,
        sourcePath: moduleKey,
        pointCount: parsedPoints.length,
      });
    }
    parsedRouteCache.set(cacheKey, null);
    return null;
  }

  const resolved: CachedParsedRoutePath = {
    routeCode: normalizedRouteCode,
    sourcePath: moduleKey,
    points: parsedPoints,
  };
  parsedRouteCache.set(cacheKey, resolved);
  return resolved;
};

const toResolvedPoint = (
  point: RouteGuidanceParsedPoint,
  options: RouteGuidanceLoadOptions
): RouteGuidanceResolvedPoint | null => {
  if (point.kind === "lnglat") {
    if (!isValidLngLat(point.lng, point.lat)) return null;
    return {
      mapXY: null,
      lngLat: [point.lng, point.lat],
    };
  }

  const extent = options.extent ?? null;
  if (!extent) return null;
  const linear = options.linear ?? null;
  const fallbackBounds = options.fallbackBounds ?? undefined;

  if (point.kind === "normalized") {
    if (!isValidMapXY(point.mapX, point.mapY)) return null;
    const lngLat = worldToLngLat(
      { x: point.mapX, z: point.mapY },
      extent,
      { linear, fallbackBounds }
    );
    if (!lngLat || !isValidLngLat(lngLat[0], lngLat[1])) return null;
    return {
      mapXY: [point.mapX, point.mapY],
      lngLat,
    };
  }

  const mapXY = worldToMapXY(
    { x: point.worldX, z: point.worldZ },
    { linear, fallbackBounds }
  );
  const lngLat = worldToLngLat(
    { x: point.worldX, z: point.worldZ },
    extent,
    { linear, fallbackBounds }
  );
  if (!mapXY || !lngLat || !isValidLngLat(lngLat[0], lngLat[1])) return null;
  return {
    mapXY,
    lngLat,
  };
};

export const loadRouteGuidancePath = async (
  routeCode: string,
  options: RouteGuidanceLoadOptions = {}
): Promise<LoadedRouteGuidancePath | null> => {
  const parsed = resolveParsedRoute(routeCode, options.routePathAssetPath);
  if (!parsed) return null;

  const resolvedPoints = dedupeSequential(
    parsed.points
      .map((point) => toResolvedPoint(point, options))
      .filter((point): point is RouteGuidanceResolvedPoint => point !== null)
  );

  if (resolvedPoints.length < 2) {
    if (import.meta.env.DEV && !warnedInvalidRouteCodes.has(`${parsed.routeCode}:${parsed.sourcePath}:resolved`)) {
      warnedInvalidRouteCodes.add(`${parsed.routeCode}:${parsed.sourcePath}:resolved`);
      console.warn("[guidance] resolved route path has insufficient points", {
        routeCode: parsed.routeCode,
        sourcePath: parsed.sourcePath,
        pointCount: resolvedPoints.length,
      });
    }
    return null;
  }

  return {
    routeCode: parsed.routeCode,
    sourcePath: parsed.sourcePath,
    points: resolvedPoints,
  };
};
