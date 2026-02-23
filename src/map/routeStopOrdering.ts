import { normalizeStopName } from "./stopProgress";

type StopLikeRecord = {
  stopName?: unknown;
  name?: unknown;
  stop?: unknown;
};

const ROUTE_STOP_FILES = import.meta.glob("/stopdata/routes/*.csv", {
  query: "?raw",
  import: "default",
  eager: true,
}) as Record<string, string>;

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

export const normalizeRouteCode = (routeCode: string | number | null | undefined): string | null => {
  if (typeof routeCode === "number" && Number.isFinite(routeCode)) {
    return String(routeCode);
  }
  return trimToNull(routeCode);
};

export const normalizeStopNameKey = (stopName: string | null | undefined): string => {
  if (typeof stopName !== "string") return "";
  return normalizeStopName(stopName);
};

export const isStopUnknown = (stopName: string | null | undefined): boolean => {
  const normalized = normalizeStopNameKey(stopName);
  return normalized.length === 0 || normalized === "n/a";
};

const parseCsvFirstColumn = (line: string): string | null => {
  const trimmed = line.trim();
  if (trimmed.length === 0) return null;
  if (trimmed.startsWith("\"")) {
    const match = trimmed.match(/^"((?:[^"]|"")*)"/);
    if (!match) return null;
    return match[1].replace(/""/g, "\"").trim() || null;
  }
  const commaIndex = trimmed.indexOf(",");
  if (commaIndex === -1) return trimmed;
  const first = trimmed.slice(0, commaIndex).trim();
  return first.length > 0 ? first : null;
};

const parseRouteStopsCsv = (raw: string): string[] => {
  const lines = raw.split(/\r?\n/);
  const stops: string[] = [];
  lines.forEach((line, index) => {
    const parsed = parseCsvFirstColumn(line);
    if (!parsed) return;
    if (index === 0 && normalizeStopNameKey(parsed) === "stop_name") return;
    stops.push(parsed);
  });
  return stops;
};

const routeStopsByCode = (() => {
  const map = new Map<string, string[]>();
  for (const [path, raw] of Object.entries(ROUTE_STOP_FILES)) {
    const routeCodeMatch = path.match(/-\s*([0-9A-Za-z]+)\.csv$/);
    const routeCode = routeCodeMatch?.[1]?.trim();
    if (!routeCode) continue;
    const stops = parseRouteStopsCsv(raw);
    if (stops.length === 0) continue;
    map.set(routeCode, stops);
  }
  return map;
})();

const parseStopFromUnknown = (value: unknown): string | null => {
  const direct = trimToNull(value);
  if (direct) return direct;
  if (!value || typeof value !== "object") return null;
  const row = value as StopLikeRecord;
  return trimToNull(row.stopName) ?? trimToNull(row.name) ?? trimToNull(row.stop);
};

export const parseOrderedStops = (value: unknown): string[] | null => {
  if (!Array.isArray(value)) return null;
  const parsed = value
    .map((entry) => parseStopFromUnknown(entry))
    .filter((entry): entry is string => typeof entry === "string");
  return parsed.length > 0 ? parsed : null;
};

export const getFallbackOrderedStopsForRoute = (
  routeCode: string | number | null | undefined
): string[] | null => {
  const normalized = normalizeRouteCode(routeCode);
  if (!normalized) return null;
  return routeStopsByCode.get(normalized) ?? null;
};
