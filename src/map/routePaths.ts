import {
  worldToLngLat,
  type MapExtent,
  type WorldToMapLinear,
} from "./coords";
import { WORLD_BOUNDS } from "./worldBounds";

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

type RoutePathFeatureProperties = {
  routeCode: string;
  sourcePath: string;
  pointCount: number;
};

type RoutePathCandidatePoint =
  | RoutePathPointNormalized
  | RoutePathPointWorld
  | RoutePathPointLngLat;

type RoutePathLoadOptions = {
  extent?: MapExtent | null;
  linear?: WorldToMapLinear | null;
};

const routePathModules = import.meta.glob("../assets/RoutePaths/*.json", {
  eager: true,
}) as Record<string, unknown>;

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

const resolveRoutePathModuleKey = (routeCode: string): string | null => {
  const normalizedRouteCode = normalizeRouteCode(routeCode);
  if (!normalizedRouteCode) return null;
  const escapedRouteCode = escapeRegExp(normalizedRouteCode);
  const wordRegex = new RegExp(`(^|[^0-9A-Za-z])${escapedRouteCode}([^0-9A-Za-z]|$)`, "i");
  const exactUnderscoreRegex = new RegExp(`_${escapedRouteCode}_`, "i");
  const candidateKeys = Object.keys(routePathModules);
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

const parsePoint = (rawPoint: unknown): RoutePathCandidatePoint | null => {
  if (!rawPoint || typeof rawPoint !== "object") return null;
  const row = rawPoint as Record<string, unknown>;

  const mapX = toFiniteNumber(row.mapX ?? row.map_x);
  const mapY = toFiniteNumber(row.mapY ?? row.map_y);
  if (mapX !== null && mapY !== null) {
    return { mapX, mapY };
  }

  const worldX = toFiniteNumber(row.worldX ?? row.world_x ?? row.x);
  const worldZ = toFiniteNumber(row.worldZ ?? row.world_z ?? row.z);
  if (worldX !== null && worldZ !== null) {
    return { worldX, worldZ };
  }

  const lng = toFiniteNumber(row.lng ?? row.lon ?? row.longitude);
  const lat = toFiniteNumber(row.lat ?? row.latitude);
  if (lng !== null && lat !== null) {
    return { lng, lat };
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

const dedupeSequentialCoordinates = (coords: [number, number][]): [number, number][] => {
  if (coords.length <= 1) return coords;
  const next: [number, number][] = [];
  for (const coordinate of coords) {
    const previous = next[next.length - 1];
    if (!previous || previous[0] !== coordinate[0] || previous[1] !== coordinate[1]) {
      next.push(coordinate);
    }
  }
  return next;
};

const toLngLatFromCandidate = (
  point: RoutePathCandidatePoint,
  options: RoutePathLoadOptions
): [number, number] | null => {
  if ("lng" in point && "lat" in point) {
    return isValidLngLat(point.lng, point.lat) ? [point.lng, point.lat] : null;
  }

  const extent = options.extent ?? null;
  if (!extent) return null;
  const linear = options.linear ?? null;
  if ("mapX" in point && "mapY" in point) {
    return worldToLngLat(
      { x: point.mapX, z: point.mapY },
      extent,
      { linear, fallbackBounds: WORLD_BOUNDS }
    );
  }
  if ("worldX" in point && "worldZ" in point) {
    return worldToLngLat(
      { x: point.worldX, z: point.worldZ },
      extent,
      { linear, fallbackBounds: WORLD_BOUNDS }
    );
  }
  return null;
};

export const loadRoutePath = async (
  routeCode: string,
  options: RoutePathLoadOptions = {}
): Promise<GeoJSON.Feature<GeoJSON.LineString, RoutePathFeatureProperties> | null> => {
  const normalizedRouteCode = normalizeRouteCode(routeCode);
  if (!normalizedRouteCode) return null;

  const moduleKey = resolveRoutePathModuleKey(normalizedRouteCode);
  if (!moduleKey) {
    if (import.meta.env.DEV && !warnedMissingRouteCodes.has(normalizedRouteCode)) {
      warnedMissingRouteCodes.add(normalizedRouteCode);
      console.warn("[route-path] missing file", {
        routeCode: normalizedRouteCode,
      });
    }
    return null;
  }

  const modulePayload = extractModulePayload(routePathModules[moduleKey]);
  const rawPoints = parseRootPoints(modulePayload);
  const coordinates = dedupeSequentialCoordinates(
    rawPoints
      .map((rawPoint) => parsePoint(rawPoint))
      .filter((point): point is RoutePathCandidatePoint => point !== null)
      .map((point) => toLngLatFromCandidate(point, options))
      .filter((coordinate): coordinate is [number, number] => coordinate !== null)
      .filter(([lng, lat]) => isValidLngLat(lng, lat))
  );

  if (coordinates.length < 2) {
    if (import.meta.env.DEV && !warnedInvalidRouteCodes.has(`${normalizedRouteCode}:${moduleKey}`)) {
      warnedInvalidRouteCodes.add(`${normalizedRouteCode}:${moduleKey}`);
      console.warn("[route-path] invalid or insufficient points", {
        routeCode: normalizedRouteCode,
        sourcePath: moduleKey,
        pointsParsed: coordinates.length,
      });
    }
    return null;
  }

  return {
    type: "Feature",
    geometry: {
      type: "LineString",
      coordinates,
    },
    properties: {
      routeCode: normalizedRouteCode,
      sourcePath: moduleKey,
      pointCount: coordinates.length,
    },
  };
};
