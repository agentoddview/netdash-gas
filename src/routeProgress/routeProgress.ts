import {
  computeStopColorsFromLiveStops,
  computeStopColorsFromRunPoints,
  type StopColor,
} from "../map/stopProgress";
import { getFallbackOrderedStopsForRoute } from "../map/routeStopOrdering";
import { stopsWorld } from "../map/stops";
import { normalizeStopNameKey } from "../map/routeStopOrdering";
import { worldToMapXY, type WorldBounds } from "../map/coords";

export type RouteProgressSnapshot = {
  orderedStops: string[];
  totalStops: number;
  completedStops: number;
  percent: number | null;
  percentLabel: string;
  colors: StopColor[];
  currentStopIndex: number;
  nextStopIndex: number;
  currentStop: string | null;
  nextStop: string | null;
  isDeadheading: boolean;
  source: "none" | "live" | "historic";
};

export type RouteProgressPoint = {
  mapX?: number | null;
  mapY?: number | null;
  x?: number | null;
  z?: number | null;
};

const emptySnapshot = (): RouteProgressSnapshot => ({
  orderedStops: [],
  totalStops: 0,
  completedStops: 0,
  percent: null,
  percentLabel: "N/A",
  colors: [],
  currentStopIndex: -1,
  nextStopIndex: -1,
  currentStop: null,
  nextStop: null,
  isDeadheading: false,
  source: "none",
});

const toComparableStopName = (value: string | null | undefined) => {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
};

export const resolveOrderedRouteStops = (args: {
  orderedStops?: string[] | null;
  routeCode?: string | null;
}) => {
  const explicitStops = Array.isArray(args.orderedStops)
    ? args.orderedStops
        .map((stop) => stop.trim())
        .filter((stop) => stop.length > 0)
    : [];
  if (explicitStops.length > 0) {
    return explicitStops;
  }
  const fallbackStops = getFallbackOrderedStopsForRoute(args.routeCode ?? "");
  return Array.isArray(fallbackStops)
    ? fallbackStops
        .map((stop) => stop.trim())
        .filter((stop) => stop.length > 0)
    : [];
};

const buildSnapshotFromColors = (args: {
  orderedStops: string[];
  colors: StopColor[];
  currentStopIndex: number;
  nextStopIndex: number;
  currentStop?: string | null;
  nextStop?: string | null;
  isDeadheading?: boolean;
  source: RouteProgressSnapshot["source"];
}): RouteProgressSnapshot => {
  const {
    orderedStops,
    colors,
    currentStopIndex,
    nextStopIndex,
    currentStop = null,
    nextStop = null,
    isDeadheading = false,
    source,
  } = args;
  const totalStops = orderedStops.length;
  const completedStops = colors.filter((color) => color === "green").length;
  const percent =
    totalStops > 0 ? Math.max(0, Math.min(1, completedStops / totalStops)) : null;
  return {
    orderedStops,
    totalStops,
    completedStops,
    percent,
    percentLabel:
      percent === null ? "N/A" : `${Math.round(percent * 100).toString()}%`,
    colors,
    currentStopIndex,
    nextStopIndex,
    currentStop,
    nextStop,
    isDeadheading,
    source,
  };
};

export const buildRouteProgressFromCounts = (args: {
  totalStops?: number | null;
  currentStopIndex?: number | null;
}): RouteProgressSnapshot => {
  const totalStops =
    typeof args.totalStops === "number" && Number.isFinite(args.totalStops)
      ? Math.max(0, Math.floor(args.totalStops))
      : 0;
  const currentStopIndex =
    typeof args.currentStopIndex === "number" &&
    Number.isFinite(args.currentStopIndex)
      ? Math.floor(args.currentStopIndex)
      : -1;
  if (totalStops <= 0) {
    return emptySnapshot();
  }
  const completedStops =
    currentStopIndex >= 0 ? Math.min(totalStops, currentStopIndex + 1) : 0;
  const colors: StopColor[] = new Array(totalStops).fill("grey");
  for (let index = 0; index < completedStops; index += 1) {
    colors[index] = "green";
  }
  if (completedStops < totalStops) {
    colors[completedStops] = "orange";
  }
  return buildSnapshotFromColors({
    orderedStops: new Array(totalStops).fill(""),
    colors,
    currentStopIndex,
    nextStopIndex: completedStops < totalStops ? completedStops : -1,
    source: "live",
  });
};

export const buildRouteProgressFromLiveData = (args: {
  orderedStops?: string[] | null;
  routeCode?: string | null;
  currentStop?: string | null;
  nextStop?: string | null;
  inferNextFromSequence?: boolean;
}): RouteProgressSnapshot => {
  const orderedStops = resolveOrderedRouteStops({
    orderedStops: args.orderedStops,
    routeCode: args.routeCode,
  });
  if (orderedStops.length === 0) {
    return emptySnapshot();
  }
  const liveProgress = computeStopColorsFromLiveStops({
    routeStops: orderedStops,
    currentStop: args.currentStop,
    nextStop: args.nextStop,
    inferNextFromSequence: args.inferNextFromSequence ?? true,
  });
  return buildSnapshotFromColors({
    orderedStops,
    colors: liveProgress.colors,
    currentStopIndex: liveProgress.currentStopIndex,
    nextStopIndex: liveProgress.nextStopIndex,
    currentStop: toComparableStopName(args.currentStop),
    nextStop: toComparableStopName(args.nextStop),
    isDeadheading: liveProgress.isDeadheading,
    source: "live",
  });
};

export const buildRouteProgressFromHistoricRun = (args: {
  orderedStops?: string[] | null;
  points?: RouteProgressPoint[] | null;
  fallbackWorldBounds?: WorldBounds | null;
  snapRadius?: number;
}): RouteProgressSnapshot => {
  const orderedStops = Array.isArray(args.orderedStops)
    ? args.orderedStops
        .map((stop) => stop.trim())
        .filter((stop) => stop.length > 0)
    : [];
  if (orderedStops.length === 0) {
    return emptySnapshot();
  }

  const stopByKey = new Map(
    stopsWorld.map((stop) => [normalizeStopNameKey(stop.name), stop] as const)
  );
  const routeStopCoords = orderedStops.map((stopName) => {
    const stop = stopByKey.get(normalizeStopNameKey(stopName));
    if (!stop) return null;
    return worldToMapXY(
      { x: stop.x, z: stop.z },
      { fallbackBounds: args.fallbackWorldBounds ?? undefined }
    );
  });

  const runPointCoords = (args.points ?? []).map((point) => {
    if (
      typeof point.mapX === "number" &&
      typeof point.mapY === "number" &&
      Number.isFinite(point.mapX) &&
      Number.isFinite(point.mapY)
    ) {
      return [point.mapX, point.mapY] as [number, number];
    }
    if (
      typeof point.x === "number" &&
      typeof point.z === "number" &&
      Number.isFinite(point.x) &&
      Number.isFinite(point.z)
    ) {
      return worldToMapXY(
        { x: point.x, z: point.z },
        { fallbackBounds: args.fallbackWorldBounds ?? undefined }
      );
    }
    return null;
  });

  const historicProgress = computeStopColorsFromRunPoints({
    routeStops: orderedStops,
    routeStopCoords,
    runPointCoords,
    snapRadius: args.snapRadius ?? 0.0045,
  });

  return buildSnapshotFromColors({
    orderedStops,
    colors: historicProgress.colors,
    currentStopIndex: historicProgress.lastVisitedStopIndex,
    nextStopIndex:
      historicProgress.lastVisitedStopIndex >= 0 &&
      historicProgress.lastVisitedStopIndex + 1 < orderedStops.length
        ? historicProgress.lastVisitedStopIndex + 1
        : -1,
    currentStop:
      historicProgress.lastVisitedStopIndex >= 0
        ? orderedStops[historicProgress.lastVisitedStopIndex] ?? null
        : null,
    nextStop:
      historicProgress.lastVisitedStopIndex >= 0 &&
      historicProgress.lastVisitedStopIndex + 1 < orderedStops.length
        ? orderedStops[historicProgress.lastVisitedStopIndex + 1]
        : null,
    source: "historic",
  });
};
