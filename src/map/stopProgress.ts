export type StopColor = "green" | "orange" | "grey";

export type LiveStopColorResult = {
  colors: StopColor[];
  currentStopIndex: number;
  nextStopIndex: number;
  isDeadheading: boolean;
};

export type RunPointStopColorResult = {
  colors: StopColor[];
  lastVisitedStopIndex: number;
  visitedStopCount: number;
  usedRunPointCount: number;
};

const normalizeWhitespace = (value: string) =>
  value.replace(/\s+/g, " ").trim();

const normalizeAtSpacing = (value: string) =>
  value.replace(/\s*@\s*/g, "@");

const normalizeSlashes = (value: string) =>
  value.replace(/\s*\/\s*/g, "/");

export const normalizeStopName = (value: string): string =>
  normalizeSlashes(normalizeAtSpacing(normalizeWhitespace(value))).toLowerCase();

const toComparableStopName = (value: string | null | undefined): string => {
  if (typeof value !== "string") return "";
  return normalizeStopName(value);
};

const isUnknownStopName = (value: string | null | undefined): boolean => {
  const normalized = toComparableStopName(value);
  return normalized.length === 0 || normalized === "n/a";
};

export const findStopIndex = (
  stops: string[],
  stopName: string | null | undefined
): number => {
  const target = toComparableStopName(stopName);
  if (!target) return -1;

  for (let i = 0; i < stops.length; i += 1) {
    if (toComparableStopName(stops[i]) === target) return i;
  }

  return -1;
};

export const findClosestStopMatches = (
  stops: string[],
  stopName: string | null | undefined,
  limit = 5
): string[] => {
  const target = toComparableStopName(stopName);
  if (!target) return [];

  const targetTokens = target.split(/[@/ ]+/).filter((token) => token.length > 0);
  if (targetTokens.length === 0) return [];

  const scored = stops
    .map((stop, index) => {
      const normalized = toComparableStopName(stop);
      if (!normalized) return null;
      let score = 0;
      if (normalized === target) score += 100;
      if (normalized.includes(target) || target.includes(normalized)) score += 60;
      const matchedTokens = targetTokens.filter((token) => normalized.includes(token)).length;
      score += matchedTokens * 8;
      score -= Math.abs(normalized.length - target.length) * 0.05;
      return { stop, index, score };
    })
    .filter((entry): entry is { stop: string; index: number; score: number } => entry !== null)
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score || a.index - b.index);

  return scored.slice(0, Math.max(1, limit)).map((entry) => entry.stop);
};

export const computeStopColorsFromLiveStops = (args: {
  routeStops: string[];
  currentStop: string | null | undefined;
  nextStop: string | null | undefined;
  inferNextFromSequence?: boolean;
}): LiveStopColorResult => {
  const { routeStops, currentStop, nextStop, inferNextFromSequence = true } = args;
  const fallbackColors: StopColor[] = new Array(routeStops.length).fill("grey");

  if (routeStops.length === 0) {
    return {
      colors: fallbackColors,
      currentStopIndex: -1,
      nextStopIndex: -1,
      isDeadheading: true,
    };
  }

  const isDeadheading = isUnknownStopName(currentStop);
  if (isDeadheading) {
    return {
      colors: fallbackColors,
      currentStopIndex: -1,
      nextStopIndex: -1,
      isDeadheading: true,
    };
  }

  const currentStopIndex = findStopIndex(routeStops, currentStop);
  const nextStopIndexFromName = findStopIndex(routeStops, nextStop);
  const nextStopIndexFromSequence =
    inferNextFromSequence &&
    currentStopIndex >= 0 &&
    currentStopIndex + 1 < routeStops.length
      ? currentStopIndex + 1
      : -1;
  const nextStopIndex =
    nextStopIndexFromName >= 0 ? nextStopIndexFromName : nextStopIndexFromSequence;

  const colors: StopColor[] = routeStops.map((_, index) => {
    if (currentStopIndex >= 0 && index <= currentStopIndex) return "green";
    if (nextStopIndex >= 0 && index === nextStopIndex && index > currentStopIndex) {
      return "orange";
    }
    return "grey";
  });

  return {
    colors,
    currentStopIndex,
    nextStopIndex,
    isDeadheading: false,
  };
};

const squaredDistance = (a: [number, number], b: [number, number]) => {
  const dx = a[0] - b[0];
  const dy = a[1] - b[1];
  return dx * dx + dy * dy;
};

export const computeStopColorsFromRunPoints = (args: {
  routeStops: string[];
  routeStopCoords: Array<[number, number] | null>;
  runPointCoords: Array<[number, number] | null>;
  snapRadius: number;
}): RunPointStopColorResult => {
  const { routeStops, routeStopCoords, runPointCoords, snapRadius } = args;
  const fallbackColors: StopColor[] = new Array(routeStops.length).fill("grey");

  if (routeStops.length === 0 || routeStopCoords.length === 0 || runPointCoords.length === 0) {
    return {
      colors: fallbackColors,
      lastVisitedStopIndex: -1,
      visitedStopCount: 0,
      usedRunPointCount: 0,
    };
  }

  const usableRunPoints = runPointCoords.filter(
    (coord): coord is [number, number] =>
      Array.isArray(coord) &&
      coord.length === 2 &&
      Number.isFinite(coord[0]) &&
      Number.isFinite(coord[1])
  );

  if (usableRunPoints.length < 2) {
    return {
      colors: fallbackColors,
      lastVisitedStopIndex: -1,
      visitedStopCount: 0,
      usedRunPointCount: usableRunPoints.length,
    };
  }

  const thresholdSquared = snapRadius * snapRadius;
  let lastVisitedStopIndex = -1;
  let visitedStopCount = 0;

  for (let stopIndex = 0; stopIndex < routeStops.length; stopIndex += 1) {
    const stopCoord = routeStopCoords[stopIndex];
    if (!stopCoord) continue;
    let visited = false;
    for (const pointCoord of usableRunPoints) {
      if (squaredDistance(stopCoord, pointCoord) <= thresholdSquared) {
        visited = true;
        break;
      }
    }
    if (!visited) continue;
    visitedStopCount += 1;
    if (stopIndex > lastVisitedStopIndex) {
      lastVisitedStopIndex = stopIndex;
    }
  }

  const colors: StopColor[] = routeStops.map((_, index) => {
    if (lastVisitedStopIndex >= 0 && index <= lastVisitedStopIndex) return "green";
    if (lastVisitedStopIndex >= 0 && index === lastVisitedStopIndex + 1) return "orange";
    return "grey";
  });

  return {
    colors,
    lastVisitedStopIndex,
    visitedStopCount,
    usedRunPointCount: usableRunPoints.length,
  };
};

