import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import maplibregl, {
  type ExpressionSpecification,
  type GeoJSONSource,
  type Map as MapLibreMap,
  type MapLayerMouseEvent,
  type MapMouseEvent,
  type StyleSpecification,
} from "maplibre-gl";
import { useTheme } from "../ThemeContext";
import type { StopOverlayContext } from "../LiveMap";
import { isRoutedRouteCode, isValidVehicle } from "../api/routeRuns";
import { useCurrentRouteRun } from "../hooks/useCurrentRouteRun";
import { useRouteRun } from "../hooks/useRouteRun";
import {
  resolveStableWorldToMapLinear,
  worldToMapXY,
  worldToLngLat,
  type MapExtent,
  type WorldToMapLinear,
  type WorldToMapSample,
} from "./coords";
import { getRoleColor } from "../utils/roleColor";
import {
  STOPS_LAYER_ID,
  STOPS_SOURCE_ID,
  buildStopsGeoJson,
  type Stop,
  type StopFeatureProperties,
  stopsWorld,
} from "./stops";
import {
  getFallbackOrderedStopsForRoute,
  isStopUnknown,
  normalizeStopNameKey,
} from "./routeStopOrdering";
import {
  computeStopColorsFromLiveStops,
  computeStopColorsFromRunPoints,
  findClosestStopMatches,
  findStopIndex,
  type StopColor,
} from "./stopProgress";
import {
  loadRouteGuidancePath,
  type RouteGuidanceResolvedPoint,
} from "./routeGuidance";
import { useGame } from "../GameContext";

export type LiveMapPlayer = {
  userId: number;
  name: string;
  displayName?: string;
  role?: string;
  team?: string;
  teamColor?: string | null;
  position?: { mapX: number; mapY: number; x?: number; y?: number };
  rank?: string | null;
  miles?: number | null;
  speedMph?: number | null;
  speed?: number | null;
  vehicle?: string | number | null;
  bus?: string | null;
  cash?: number | null;
  routeCode?: string | null;
  currentStopCode?: string | null;
  nextStop?: string | null;
  orderedRouteStops?: string[] | null;
  freedriveEnabled?: boolean | null;
};

export type DotSize = "small" | "medium" | "large";

export type LiveMapMaplibreProps = {
  players: LiveMapPlayer[];
  serverId?: string | null;
  selectedUserId: number | null;
  selectedStopName?: string | null;
  activeRouteRunId?: string | null;
  stopOverlayContext?: StopOverlayContext | null;
  onSelectUserId: (userId: number | null) => void;
  onSelectStopName?: (stopName: string | null) => void;
  followSelected?: boolean;
  centerOnUserRequest?: { userId: number; nonce: number } | null;
  centerOnStopRequest?: { stopName: string; nonce: number } | null;
  className?: string;
  dotRadius?: number;
  zoomToCursor?: boolean;
  showStops?: boolean;
  mapRef?: React.MutableRefObject<MapLibreMap | null>;
  defaultViewRef?: React.MutableRefObject<{ center: [number, number]; zoom: number } | null>;
  boundsRef?: React.MutableRefObject<maplibregl.LngLatBoundsLike | null>;
};

type HoverState = {
  userId: number;
  x: number;
  y: number;
};

type StopHoverState = {
  name: string;
  detail: string;
  x: number;
  y: number;
};

type PlayerFeatureProperties = {
  userId: number;
  color: string;
};

type RouteRunFeatureProperties = {
  runId: string | null;
  routeCode: string | null;
  speedMph: number;
  ts: number;
};

type RouteRunFeatureCollection = GeoJSON.FeatureCollection<
  GeoJSON.LineString,
  RouteRunFeatureProperties
>;

type RouteGuidanceFeatureProperties = {
  routeCode: string;
  sourcePath: string;
  pointCount: number;
  segment: "remaining" | "traveled";
  clearing: boolean;
  progress: number;
};

type RouteGuidanceFeatureCollection = GeoJSON.FeatureCollection<
  GeoJSON.LineString,
  RouteGuidanceFeatureProperties
>;

type OverlayCoordSpace = "normalized" | "lnglat";

type StopsBuildDepsSnapshot = {
  extentKey: string;
  linearKey: string;
  extentReady: boolean;
  mapReady: boolean;
  mapInstanceId: number;
  pagePath: string;
  serverId: string | null;
};

const BASE_URL = import.meta.env.BASE_URL ?? "/";
const withBase = (path: string) => `${BASE_URL.replace(/\/?$/, "/")}${path.replace(/^\//, "")}`;
const MAP_ASSET_VERSION = (import.meta.env.VITE_MAP_ASSET_VERSION ?? "").trim();
const withMapVersion = (url: string) => {
  if (!MAP_ASSET_VERSION) return url;
  const joiner = url.includes("?") ? "&" : "?";
  return `${url}${joiner}v=${encodeURIComponent(MAP_ASSET_VERSION)}`;
};
const buildMapImageUrl = (basePath: string, filename: string) =>
  withMapVersion(withBase(`${basePath}/${filename}`));
const FALLBACK_IMAGE_SIZE = { w: 15469, h: 9504 };
const HALF_WIDTH_LNG = 0.05;
const DEG2RAD = Math.PI / 180;
const MIN_READY_SIZE = 300;
const ENSURE_FIT_TIMEOUT_MS = 2000;

type Extent = MapExtent;

type ExtentInfo = {
  extent: Extent;
  aspect: number;
};

const MIN_ZOOM = -2;
const MAX_ZOOM = 20;
const MOBILE_MAX_ZOOM = 16;

const isMobileDevice = (): boolean => {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent;
  return /Android|iPhone|iPad|iPod/i.test(ua) || (navigator.maxTouchPoints > 1 && /Macintosh/i.test(ua));
};
const ROUTE_RUN_SOURCE_ID = "route-run-src";
const ROUTE_RUN_LAYER_ID = "route-run-layer";
const ROUTE_GUIDANCE_SOURCE_ID = "route-guidance-src";
const ROUTE_GUIDANCE_LAYER_ID = "route-guidance-line";
const ROUTE_GUIDANCE_TRAVELED_LAYER_ID = "route-guidance-line-traveled";
const MAX_ROUTE_RUN_POINTS = 12_000;
const MAX_ROUTE_RUN_SEGMENTS = 4000;
const ZERO_SEGMENT_THRESHOLD = 1e-6;
const NORMALIZED_MIN = -0.1;
const NORMALIZED_MAX = 1.1;
const EXTENT_KEY_PRECISION = 8;
const STOPS_RANGE_EPSILON = 1e-9;
const COORD_ASSERT_MIN = -0.25;
const COORD_ASSERT_MAX = 1.25;
const ROUTE_CLEAR_SNAP_NORM = 0.006;
const ROUTE_CLEAR_SNAP_LNGLAT = 0.001;
const STOP_PROGRESS_SNAP_RADIUS_NORM = 0.0045;

const clampLat = (value: number) => Math.max(-85, Math.min(85, value));

function mercatorYFromLat(latDeg: number) {
  const lat = (clampLat(latDeg) * Math.PI) / 180;
  return Math.log(Math.tan(Math.PI / 4 + lat / 2));
}

function latFromMercatorY(y: number) {
  return (2 * Math.atan(Math.exp(y)) - Math.PI / 2) * 180 / Math.PI;
}

const isLikelyNormalizedCoord = (value: number) =>
  Number.isFinite(value) && value >= NORMALIZED_MIN && value <= NORMALIZED_MAX;

const createEmptyRouteRunFeatureCollection = (): RouteRunFeatureCollection => ({
  type: "FeatureCollection",
  features: [],
});

const createEmptyRouteGuidanceFeatureCollection = (): RouteGuidanceFeatureCollection => ({
  type: "FeatureCollection",
  features: [],
});

type RouteRunVertex = {
  coords: [number, number];
  speedMph: number;
  ts: number;
  mapXY: [number, number] | null;
};

type RouteRunBuildDebug = {
  isCurrentRun: boolean;
  appendedLiveTip: boolean;
  lastApiPointTs: number | null;
  liveDotTs: number | null;
  dotGapNormalized: number | null;
};

const ROUTE_RUN_SPEED_COLOR_EXPRESSION: ExpressionSpecification = [
  "interpolate",
  ["linear"],
  ["coalesce", ["get", "speedMph"], 0],
  0,
  "#ef4444",
  5,
  "#f97316",
  12,
  "#fb923c",
  20,
  "#fde047",
  30,
  "#4ade80",
  40,
  "#22d3ee",
  55,
  "#3b82f6",
];

const downsampleRouteRunVertices = (
  vertices: RouteRunVertex[],
  maxVertices: number
): RouteRunVertex[] => {
  if (vertices.length <= maxVertices) return vertices;
  const targetCount = Math.max(2, maxVertices);
  const step = (vertices.length - 1) / (targetCount - 1);
  const sampled: RouteRunVertex[] = [];
  let lastIndex = -1;
  for (let i = 0; i < targetCount; i += 1) {
    const index = Math.min(
      vertices.length - 1,
      Math.round(i * step)
    );
    if (index === lastIndex) continue;
    sampled.push(vertices[index]);
    lastIndex = index;
  }
  const finalVertex = vertices[vertices.length - 1];
  if (sampled[sampled.length - 1] !== finalVertex) {
    sampled.push(finalVertex);
  }
  return sampled;
};

type GuidanceTrailSample = {
  mapXY: [number, number] | null;
  lngLat: [number, number] | null;
};

type GuidanceSnapResult = {
  progress: number;
  checkedPoints: number;
  snappedPoints: number;
  maxSnappedDistance: number | null;
  threshold: number | null;
};

type GuidanceNearestVertex = {
  index: number;
  distance: number;
  threshold: number;
  coordSpace: "normalized" | "lnglat";
};

type GuidanceLineSplit = {
  traveled: [number, number][];
  remaining: [number, number][];
};

type GuidanceProgressSnapshot = {
  progress: number;
  processedTrailCount: number;
};

const distanceSquared = (
  a: [number, number],
  b: [number, number]
): number => {
  const dx = a[0] - b[0];
  const dy = a[1] - b[1];
  return dx * dx + dy * dy;
};

const findNearestGuidanceVertex = (
  points: RouteGuidanceResolvedPoint[],
  sample: GuidanceTrailSample
): GuidanceNearestVertex | null => {
  if (sample.mapXY) {
    let bestIndex = -1;
    let bestDistanceSquared = Number.POSITIVE_INFINITY;
    for (let i = 0; i < points.length; i += 1) {
      const routePoint = points[i].mapXY;
      if (!routePoint) continue;
      const candidateDistanceSquared = distanceSquared(sample.mapXY, routePoint);
      if (candidateDistanceSquared < bestDistanceSquared) {
        bestDistanceSquared = candidateDistanceSquared;
        bestIndex = i;
      }
    }
    if (bestIndex >= 0) {
      return {
        index: bestIndex,
        distance: Math.sqrt(bestDistanceSquared),
        threshold: ROUTE_CLEAR_SNAP_NORM,
        coordSpace: "normalized",
      };
    }
  }

  if (sample.lngLat) {
    let bestIndex = -1;
    let bestDistanceSquared = Number.POSITIVE_INFINITY;
    for (let i = 0; i < points.length; i += 1) {
      const candidateDistanceSquared = distanceSquared(sample.lngLat, points[i].lngLat);
      if (candidateDistanceSquared < bestDistanceSquared) {
        bestDistanceSquared = candidateDistanceSquared;
        bestIndex = i;
      }
    }
    if (bestIndex >= 0) {
      return {
        index: bestIndex,
        distance: Math.sqrt(bestDistanceSquared),
        threshold: ROUTE_CLEAR_SNAP_LNGLAT,
        coordSpace: "lnglat",
      };
    }
  }

  return null;
};

const snapProgressIndex = (
  points: RouteGuidanceResolvedPoint[],
  samples: GuidanceTrailSample[],
  initialProgress: number
): GuidanceSnapResult => {
  if (points.length < 2 || samples.length === 0) {
    return {
      progress: initialProgress,
      checkedPoints: 0,
      snappedPoints: 0,
      maxSnappedDistance: null,
      threshold: null,
    };
  }

  let furthestProgress = Math.max(0, initialProgress);
  let checkedPoints = 0;
  let snappedPoints = 0;
  let maxSnappedDistance: number | null = null;
  let lastThreshold: number | null = null;

  for (const sample of samples) {
    checkedPoints += 1;
    const nearest = findNearestGuidanceVertex(points, sample);
    if (!nearest) continue;
    if (nearest.distance > nearest.threshold) continue;
    snappedPoints += 1;
    lastThreshold = nearest.threshold;
    if (maxSnappedDistance === null || nearest.distance > maxSnappedDistance) {
      maxSnappedDistance = nearest.distance;
    }
    if (nearest.index > furthestProgress) {
      furthestProgress = nearest.index;
    }
  }

  return {
    progress: furthestProgress,
    checkedPoints,
    snappedPoints,
    maxSnappedDistance,
    threshold: lastThreshold,
  };
};

const interpolateLngLat = (
  start: [number, number],
  end: [number, number],
  t: number
): [number, number] => [
  start[0] + (end[0] - start[0]) * t,
  start[1] + (end[1] - start[1]) * t,
];

const dedupeLineCoordinates = (coords: [number, number][]): [number, number][] => {
  const deduped: [number, number][] = [];
  for (const coord of coords) {
    const previous = deduped[deduped.length - 1];
    if (!previous || previous[0] !== coord[0] || previous[1] !== coord[1]) {
      deduped.push(coord);
    }
  }
  return deduped;
};

const sliceGuidanceTraveledCoordinates = (
  points: RouteGuidanceResolvedPoint[],
  progress: number
): [number, number][] => {
  if (points.length < 2) return [];
  const maxProgress = points.length - 1;
  const clampedProgress = Math.max(0, Math.min(maxProgress, progress));
  if (clampedProgress <= 0) return [];
  const segmentIndex = Math.floor(clampedProgress);
  const t = clampedProgress - segmentIndex;
  if (segmentIndex >= points.length - 1) {
    return points.map((point) => point.lngLat);
  }
  const start = points[segmentIndex].lngLat;
  const end = points[segmentIndex + 1].lngLat;
  const endCoord = interpolateLngLat(start, end, t);
  const traveled = [
    ...points.slice(0, segmentIndex + 1).map((point) => point.lngLat),
    endCoord,
  ];
  return dedupeLineCoordinates(traveled);
};

const splitLineByIndex = (
  points: RouteGuidanceResolvedPoint[],
  progress: number
): GuidanceLineSplit => {
  const traveled = sliceGuidanceTraveledCoordinates(points, progress);
  const remaining = sliceGuidanceCoordinates(points, progress);
  return {
    traveled: traveled.length >= 2 ? traveled : [],
    remaining: remaining.length >= 2 ? remaining : [],
  };
};

const mergeProgressSnapshots = (
  current: GuidanceProgressSnapshot,
  incoming: GuidanceProgressSnapshot
): GuidanceProgressSnapshot => ({
  progress: Math.max(current.progress, incoming.progress),
  processedTrailCount: Math.max(current.processedTrailCount, incoming.processedTrailCount),
});

const sliceGuidanceCoordinates = (
  points: RouteGuidanceResolvedPoint[],
  progress: number
): [number, number][] => {
  if (points.length < 2) return [];
  const maxProgress = points.length - 1;
  const clampedProgress = Math.max(0, Math.min(maxProgress, progress));
  const segmentIndex = Math.floor(clampedProgress);
  const t = clampedProgress - segmentIndex;
  if (segmentIndex >= points.length - 1) {
    return [points[points.length - 1].lngLat];
  }
  const start = points[segmentIndex].lngLat;
  const end = points[segmentIndex + 1].lngLat;
  const first = interpolateLngLat(start, end, t);
  const remaining: [number, number][] = [
    first,
    ...points.slice(segmentIndex + 1).map((point) => point.lngLat),
  ];
  const deduped: [number, number][] = [];
  for (const coord of remaining) {
    const previous = deduped[deduped.length - 1];
    if (!previous || previous[0] !== coord[0] || previous[1] !== coord[1]) {
      deduped.push(coord);
    }
  }
  return deduped;
};

function computeAspectCorrectImageCoords(opts: {
  centerLng: number;
  centerLat: number;
  halfWidthLng: number;
  imageWidth: number;
  imageHeight: number;
}) {
  const { centerLng, centerLat, halfWidthLng, imageWidth, imageHeight } = opts;
  const aspect = imageWidth / imageHeight;
  const y0 = mercatorYFromLat(centerLat);
  // Mercator x is linear in radians. Convert degrees to radians for projected width.
  const projectedWidth = 2 * halfWidthLng * DEG2RAD;
  const projectedHalfHeight = (projectedWidth / aspect) / 2;
  const yTop = y0 + projectedHalfHeight;
  const yBot = y0 - projectedHalfHeight;
  const latTop = latFromMercatorY(yTop);
  const latBot = latFromMercatorY(yBot);
  const lngL = centerLng - halfWidthLng;
  const lngR = centerLng + halfWidthLng;
  return {
    coords: [
      [lngL, latTop],
      [lngR, latTop],
      [lngR, latBot],
      [lngL, latBot],
    ] as [number, number][],
    bounds: { lngL, lngR, latTop, latBot },
    aspect,
  };
}

const loadMapExtent = async (mapImageUrl: string): Promise<ExtentInfo> => {
  const img = new Image();
  img.src = mapImageUrl;
  try {
    await img.decode();
  } catch {
    // img.decode() can fail on mobile due to memory constraints —
    // fall back to natural dimensions via onload or use fallback sizes
    await new Promise<void>((resolve, reject) => {
      if (img.naturalWidth > 0) { resolve(); return; }
      img.onload = () => resolve();
      img.onerror = () => reject(new Error("Image load failed"));
    });
  }
  const w = img.naturalWidth || FALLBACK_IMAGE_SIZE.w;
  const h = img.naturalHeight || FALLBACK_IMAGE_SIZE.h;
  const { bounds, aspect } = computeAspectCorrectImageCoords({
    centerLng: 0,
    centerLat: 0,
    halfWidthLng: HALF_WIDTH_LNG,
    imageWidth: w,
    imageHeight: h,
  });
  return {
    extent: {
      minLng: bounds.lngL,
      maxLng: bounds.lngR,
      minLat: bounds.latBot,
      maxLat: bounds.latTop,
    },
    aspect,
  };
};

const getFallbackExtent = (): ExtentInfo => {
  const { bounds, aspect } = computeAspectCorrectImageCoords({
    centerLng: 0,
    centerLat: 0,
    halfWidthLng: HALF_WIDTH_LNG,
    imageWidth: FALLBACK_IMAGE_SIZE.w,
    imageHeight: FALLBACK_IMAGE_SIZE.h,
  });
  return {
    extent: {
      minLng: bounds.lngL,
      maxLng: bounds.lngR,
      minLat: bounds.latBot,
      maxLat: bounds.latTop,
    },
    aspect,
  };
};

const getImageCoords = (extent: Extent): [[number, number], [number, number], [number, number], [number, number]] => [
  [extent.minLng, extent.maxLat],
  [extent.maxLng, extent.maxLat],
  [extent.maxLng, extent.minLat],
  [extent.minLng, extent.minLat],
];

const getOverlayCoordSpace = (extent: Extent): OverlayCoordSpace => {
  const looksNormalizedLng =
    extent.minLng >= COORD_ASSERT_MIN &&
    extent.maxLng <= COORD_ASSERT_MAX;
  const looksNormalizedLat =
    extent.minLat >= COORD_ASSERT_MIN &&
    extent.maxLat <= COORD_ASSERT_MAX;
  return looksNormalizedLng && looksNormalizedLat ? "normalized" : "lnglat";
};

const formatLinearKey = (linear: WorldToMapLinear | null) => {
  if (!linear) return "none";
  return [
    linear.xScale.toFixed(8),
    linear.xOffset.toFixed(8),
    linear.zScale.toFixed(8),
    linear.zOffset.toFixed(8),
  ].join("|");
};

const trimToNull = (value: unknown): string | null => {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
};

const buildBaseStyle = (background: string): StyleSpecification => ({
  version: 8,
  sources: {},
  layers: [
    {
      id: "bg",
      type: "background",
      paint: { "background-color": background },
    },
  ],
});

const LiveMapMaplibre: React.FC<LiveMapMaplibreProps> = ({
  players,
  serverId = null,
  selectedUserId,
  selectedStopName = null,
  activeRouteRunId = null,
  stopOverlayContext = null,
  onSelectUserId,
  onSelectStopName,
  followSelected = false,
  centerOnUserRequest = null,
  centerOnStopRequest = null,
  className,
  dotRadius = 6,
  zoomToCursor = true,
  showStops = true,
  mapRef: externalMapRef,
  defaultViewRef,
  boundsRef,
}) => {
  const { gameConfig } = useGame();
  const { theme } = useTheme();
  const mapImageUrls = useMemo(
    () => ({
      low: buildMapImageUrl(gameConfig.mapImagePath, "base_low.png"),
      mid: buildMapImageUrl(gameConfig.mapImagePath, "base_mid.png"),
      high: (id: string) =>
        buildMapImageUrl(gameConfig.mapImagePath, `base_hi_${id}.png`),
    }),
    [gameConfig.mapImagePath]
  );
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const internalMapRef = useRef<MapLibreMap | null>(null);
  const mapRef = externalMapRef ?? internalMapRef;
  const [mapReady, setMapReady] = useState(false);
  const [extent, setExtent] = useState<Extent | null>(null);
  const [extentError, setExtentError] = useState<string | null>(null);
  const [containerReady, setContainerReady] = useState(false);
  const containerReadyRef = useRef(false);
  const containerSizeRef = useRef({ w: 0, h: 0 });
  const didInitialFitRef = useRef(false);
  const initialFitRafRef = useRef<number | null>(null);
  const autoFitTimerRef = useRef<number | null>(null);
  const lastAutoFitSizeRef = useRef<{ w: number; h: number } | null>(null);
  const ensureFitRafRef = useRef<number | null>(null);
  const ensureFitRaf2Ref = useRef<number | null>(null);
  const ensureFitTimerRef = useRef<number | null>(null);
  const ensureFitStartRef = useRef<number | null>(null);
  const hasUserInteractedRef = useRef(false);
  const selectedUserIdRef = useRef<number | null>(selectedUserId);
  const onSelectUserIdRef = useRef(onSelectUserId);
  const onSelectStopNameRef = useRef(onSelectStopName);
  const showStopsRef = useRef(showStops);
  const hoverRef = useRef<HoverState | null>(null);
  const stopHoverRef = useRef<StopHoverState | null>(null);
  const handledCenterRequestRef = useRef<string | null>(null);
  const handledCenterStopRequestRef = useRef<string | null>(null);
  const [hoverState, setHoverState] = useState<HoverState | null>(null);
  const [stopHoverState, setStopHoverState] = useState<StopHoverState | null>(null);
  const [stopsBaseVersion, setStopsBaseVersion] = useState(0);
  const playerByIdRef = useRef<Map<number, LiveMapPlayer>>(new Map());
  const featureCollectionRef = useRef<
    GeoJSON.FeatureCollection<GeoJSON.Point, PlayerFeatureProperties>
  >({
    type: "FeatureCollection",
    features: [],
  } as GeoJSON.FeatureCollection<GeoJSON.Point, PlayerFeatureProperties>);
  const routeRunFeatureCollectionRef = useRef<RouteRunFeatureCollection>(
    createEmptyRouteRunFeatureCollection()
  );
  const routeGuidanceFeatureCollectionRef = useRef<RouteGuidanceFeatureCollection>(
    createEmptyRouteGuidanceFeatureCollection()
  );
  const stopsFeatureCollectionRef = useRef<
    GeoJSON.FeatureCollection<GeoJSON.Point, StopFeatureProperties>
  >({
    type: "FeatureCollection",
    features: [],
  });
  const lastStopsGeoJsonRef = useRef<
    GeoJSON.FeatureCollection<GeoJSON.Point, StopFeatureProperties>
  >({
    type: "FeatureCollection",
    features: [],
  });
  const baseStopsFeatureCollectionRef = useRef<
    GeoJSON.FeatureCollection<GeoJSON.Point, StopFeatureProperties>
  >({
    type: "FeatureCollection",
    features: [],
  });
  const mapInstanceIdRef = useRef(0);
  const stopsBuiltExtentKeyRef = useRef<string | null>(null);
  const stopsBuildCountRef = useRef(0);
  const stopsBuildDepsRef = useRef<StopsBuildDepsSnapshot | null>(null);
  const didLogWorldToLngLatSampleRef = useRef(false);
  const lastPlayerPathLogKeyRef = useRef<string | null>(null);
  const lastStopsFailKeyRef = useRef<string | null>(null);
  const lastStopsLayerOrderLogKeyRef = useRef<string | null>(null);
  const routeGuidanceLoadTokenRef = useRef(0);
  const routeGuidanceProgressByUserRef = useRef<Map<string, number>>(new Map());
  const routeGuidanceProcessedTrailCountRef = useRef<Map<string, number>>(new Map());
  const routeGuidanceActiveKeyRef = useRef<string | null>(null);
  const selectionTokenRef = useRef(0);
  const [activeSelectionToken, setActiveSelectionToken] = useState(0);
  const extentAspectRef = useRef(1);
  const { data: currentRouteRun } = useCurrentRouteRun(serverId, selectedUserId);
  const isCurrentRouteRunActive =
    activeRouteRunId !== null &&
    currentRouteRun !== null &&
    currentRouteRun !== undefined &&
    currentRouteRun.id === activeRouteRunId;
  const shouldFetchRouteRunDetail =
    activeRouteRunId !== null && !isCurrentRouteRunActive;
  const { data: selectedRouteRun } = useRouteRun(activeRouteRunId, {
    enabled: shouldFetchRouteRunDetail,
    refetchIntervalMs: false,
  });
  const activeRouteRun = activeRouteRunId
    ? isCurrentRouteRunActive
      ? currentRouteRun
      : selectedRouteRun
    : null;
  const activeRouteRunPoints = useMemo(() => {
    const points = activeRouteRun?.points ?? [];
    if (points.length <= MAX_ROUTE_RUN_POINTS) return points;
    return points.slice(points.length - MAX_ROUTE_RUN_POINTS);
  }, [activeRouteRun]);
  const selectedTrailKey =
    serverId && selectedUserId !== null
      ? `${serverId}:${selectedUserId}:${activeRouteRunId ?? "none"}`
      : null;

  const backgroundColor = theme === "light" ? "#e6ebf5" : "#0b1220";
  const highlightColor = theme === "light" ? "#2563eb" : "#60a5fa";
  const borderColor = theme === "light" ? "#0b0f1e" : "#0b0f1e";
  const stopFillColor = theme === "light" ? "#f97316" : "#fb923c";
  const stopStrokeColor = theme === "light" ? "#ffffff" : "#0b0f1e";
  const routeStopPassedColor = theme === "light" ? "#16a34a" : "#22c55e";
  const routeStopNextColor = theme === "light" ? "#ea580c" : "#fb923c";
  const routeStopFutureColor = theme === "light" ? "#64748b" : "#94a3b8";
  const routeStopStrokeColor = theme === "light" ? "#f8fafc" : "#0b1220";
  const stopSelectColor = theme === "light" ? "#0284c7" : "#22d3ee";
  const stopSelectStrokeColor = theme === "light" ? "#f8fafc" : "#0b1220";

  const doInitialFit = useCallback(
    (
      map: maplibregl.Map,
      bounds: maplibregl.LngLatBoundsLike,
      imageAspect: number
    ) => {
      map.resize();
      map.fitBounds(bounds, { padding: 40, duration: 0 });

      const canvas = map.getCanvas();
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      const containerAspect = w > 0 && h > 0 ? w / h : null;

      const fitZoom = map.getZoom();
      map.setMinZoom(Math.max(fitZoom - 3, MIN_ZOOM));
      const dynMax = isMobileDevice() ? MOBILE_MAX_ZOOM : MAX_ZOOM;
      map.setMaxZoom(Math.max(Math.min(dynMax, fitZoom + 12), dynMax));

      // If the container is wider than the image aspect, bump zoom so the map
      // fills width (cover) instead of showing huge side gutters (contain).
      if (containerAspect && containerAspect > imageAspect) {
        const extraZoom = Math.log2(containerAspect / imageAspect);
        const z0 = map.getZoom();
        const z1 = z0 + extraZoom;
        const minZoom = map.getMinZoom();
        const maxZoom = map.getMaxZoom();
        const clamped = Math.min(maxZoom, Math.max(minZoom, z1));
        map.jumpTo({ center: map.getCenter(), zoom: clamped });
      }

    },
    []
  );

  const scheduleAutoFit = useCallback(
    (
      map: maplibregl.Map,
      bounds: maplibregl.LngLatBoundsLike,
      reason: "load" | "resize" | "fullscreen",
      imageAspect: number
    ) => {
      if (hasUserInteractedRef.current) return;
      const { w, h } = containerSizeRef.current;
      if (w < MIN_READY_SIZE || h < MIN_READY_SIZE) return;

      if (autoFitTimerRef.current !== null) {
        window.clearTimeout(autoFitTimerRef.current);
      }
      autoFitTimerRef.current = window.setTimeout(() => {
        autoFitTimerRef.current = null;
        if (hasUserInteractedRef.current) return;
        const size = containerSizeRef.current;
        if (size.w < MIN_READY_SIZE || size.h < MIN_READY_SIZE) return;
        const lastSize = lastAutoFitSizeRef.current;
        const dw = lastSize ? Math.abs(size.w - lastSize.w) : Infinity;
        const dh = lastSize ? Math.abs(size.h - lastSize.h) : Infinity;
        const widthDeltaRatio = lastSize ? dw / Math.max(1, lastSize.w) : 1;
        const heightDeltaRatio = lastSize ? dh / Math.max(1, lastSize.h) : 1;
        const significantChange =
          !lastSize || dw > 40 || dh > 40 || widthDeltaRatio > 0.1 || heightDeltaRatio > 0.1;
        if (!significantChange && reason !== "load") return;
        doInitialFit(map, bounds, imageAspect);
        lastAutoFitSizeRef.current = { w: size.w, h: size.h };
        didInitialFitRef.current = true;
      }, 200);
    },
    [doInitialFit]
  );

  const ensureInitialFit = useCallback(() => {
    if (hasUserInteractedRef.current || didInitialFitRef.current) return;
    const map = mapRef.current;
    const bounds = boundsRef?.current;
    if (!map || !bounds) return;
    const container = map.getContainer();
    const w = container.clientWidth;
    const h = container.clientHeight;
    if (w < MIN_READY_SIZE || h < MIN_READY_SIZE) return;
    if (ensureFitRafRef.current !== null || ensureFitRaf2Ref.current !== null) return;
    const snapshot = { w, h };
    ensureFitRafRef.current = requestAnimationFrame(() => {
      ensureFitRafRef.current = null;
      if (hasUserInteractedRef.current || didInitialFitRef.current) return;
      const w1 = container.clientWidth;
      const h1 = container.clientHeight;
      if (Math.abs(w1 - snapshot.w) > 1 || Math.abs(h1 - snapshot.h) > 1) return;
      ensureFitRaf2Ref.current = requestAnimationFrame(() => {
        ensureFitRaf2Ref.current = null;
        if (hasUserInteractedRef.current || didInitialFitRef.current) return;
        const w2 = container.clientWidth;
        const h2 = container.clientHeight;
        if (Math.abs(w2 - snapshot.w) > 1 || Math.abs(h2 - snapshot.h) > 1) return;
        doInitialFit(map, bounds, extentAspectRef.current);
        didInitialFitRef.current = true;
      });
    });
  }, [boundsRef, doInitialFit, mapRef]);

  const startEnsureInitialFit = useCallback(() => {
    if (ensureFitTimerRef.current !== null) return;
    ensureFitStartRef.current = performance.now();
    const tick = () => {
      if (hasUserInteractedRef.current || didInitialFitRef.current) {
        if (ensureFitTimerRef.current !== null) {
          window.clearTimeout(ensureFitTimerRef.current);
          ensureFitTimerRef.current = null;
        }
        return;
      }
      ensureInitialFit();
      const start = ensureFitStartRef.current ?? performance.now();
      if (
        !didInitialFitRef.current &&
        performance.now() - start < ENSURE_FIT_TIMEOUT_MS
      ) {
        ensureFitTimerRef.current = window.setTimeout(tick, 120);
      } else {
        ensureFitTimerRef.current = null;
      }
    };
    tick();
  }, [ensureInitialFit]);

  useEffect(() => {
    const container = mapContainerRef.current?.parentElement ?? mapContainerRef.current;
    if (!container) return;
    const handleResize = () => {
      const w = container.clientWidth;
      const h = container.clientHeight;
      containerSizeRef.current = { w, h };
      if (!containerReadyRef.current && w > 50 && h > 50) {
        containerReadyRef.current = true;
        setContainerReady(true);
      }
    };
    handleResize();
    const ro = new ResizeObserver(handleResize);
    ro.observe(container);
    return () => {
      ro.disconnect();
    };
  }, [startEnsureInitialFit]);


  useEffect(() => {
    let cancelled = false;
    loadMapExtent(mapImageUrls.low)
      .then((next) => {
        if (cancelled) return;
        setExtent(next.extent);
        extentAspectRef.current = next.aspect;
        setExtentError(null);
        startEnsureInitialFit();
      })
      .catch((err) => {
        if (!cancelled) {
          const fallback = getFallbackExtent();
          setExtent(fallback.extent);
          extentAspectRef.current = fallback.aspect;
          const message = err instanceof Error ? err.message : "Unknown error";
          console.error("[map] Failed to load raster for extent:", message);
          setExtentError(message);
          startEnsureInitialFit();
        }
      });
    return () => {
      cancelled = true;
    };
  }, [mapImageUrls.low, startEnsureInitialFit]);

  useEffect(() => {
    selectedUserIdRef.current = selectedUserId;
  }, [selectedUserId]);

  useEffect(() => {
    onSelectUserIdRef.current = onSelectUserId;
  }, [onSelectUserId]);

  useEffect(() => {
    onSelectStopNameRef.current = onSelectStopName;
  }, [onSelectStopName]);

  useEffect(() => {
    showStopsRef.current = showStops;
  }, [showStops]);

  useLayoutEffect(() => {
    selectionTokenRef.current += 1;
    const token = selectionTokenRef.current;
    setActiveSelectionToken(token);
    if (import.meta.env.DEV) {
      console.debug("[trail] select", {
        token,
        serverId,
        userId: selectedUserId,
        runId: activeRouteRunId,
      });
    }
  }, [activeRouteRunId, selectedTrailKey, selectedUserId, serverId]);

  const playerById = useMemo(() => {
    const next = new Map<number, LiveMapPlayer>();
    players.forEach((player) => {
      const mapX = player.position?.mapX;
      const mapY = player.position?.mapY;
      if (!Number.isFinite(mapX) || !Number.isFinite(mapY)) return;
      next.set(player.userId, player);
    });
    return next;
  }, [players]);

  useEffect(() => {
    playerByIdRef.current = playerById;
  }, [playerById]);

  const stopByNameKey = useMemo(() => {
    const next = new Map<string, Stop>();
    for (const stop of stopsWorld) {
      next.set(normalizeStopNameKey(stop.name), stop);
    }
    return next;
  }, []);

  const selectedPlayer = useMemo(() => {
    if (selectedUserId === null) return null;
    return players.find((player) => player.userId === selectedUserId) ?? null;
  }, [players, selectedUserId]);
  const selectedPlayerRouteCode =
    trimToNull(selectedPlayer?.routeCode);
  const selectedPlayerVehicleValue =
    selectedPlayer?.vehicle === null || selectedPlayer?.vehicle === undefined
      ? null
      : String(selectedPlayer.vehicle);
  const selectedPlayerCurrentStop = trimToNull(selectedPlayer?.currentStopCode);
  const selectedPlayerNextStop = trimToNull(selectedPlayer?.nextStop);
  const activeRunRouteCode = trimToNull(activeRouteRun?.route_code);
  const activeRunCurrentStopRaw = trimToNull(activeRouteRun?.currentStop);
  const guidanceViewingMode: "none" | "current" | "past" = activeRouteRun
    ? isCurrentRouteRunActive
      ? "current"
      : "past"
    : "none";
  const guidanceRouteCode =
    activeRouteRunId !== null
      ? activeRunRouteCode
      : selectedPlayerRouteCode;
  const guidanceCurrentStop =
    activeRunCurrentStopRaw ??
    (guidanceViewingMode === "current" ? selectedPlayerCurrentStop : null);
  const allowRouteClearing =
    guidanceViewingMode === "current" &&
    isRoutedRouteCode(guidanceRouteCode) &&
    !isStopUnknown(guidanceCurrentStop);
  const selectedPlayerOrderedStops = useMemo(() => {
    if (!Array.isArray(selectedPlayer?.orderedRouteStops)) return null;
    const orderedStops = selectedPlayer.orderedRouteStops
      .map((stop) => (typeof stop === "string" ? stop.trim() : ""))
      .filter((stop) => stop.length > 0);
    return orderedStops.length > 0 ? orderedStops : null;
  }, [selectedPlayer?.orderedRouteStops]);
  const stopOverlayRouteCode = useMemo(() => {
    if (stopOverlayContext?.mode === "run") {
      const runRouteCode = trimToNull(stopOverlayContext.routeCode);
      if (runRouteCode) return runRouteCode;
      if (isCurrentRouteRunActive) return selectedPlayerRouteCode;
      return null;
    }
    return selectedPlayerRouteCode;
  }, [isCurrentRouteRunActive, selectedPlayerRouteCode, stopOverlayContext]);
  const stopOverlayCurrentStop = useMemo(() => {
    if (stopOverlayContext?.mode === "run") {
      const runCurrentStop = trimToNull(stopOverlayContext.currentStop);
      if (isCurrentRouteRunActive && isStopUnknown(runCurrentStop)) {
        return selectedPlayerCurrentStop;
      }
      return runCurrentStop;
    }
    return selectedPlayerCurrentStop;
  }, [isCurrentRouteRunActive, selectedPlayerCurrentStop, stopOverlayContext]);
  const stopOverlayNextStop = useMemo(() => {
    if (stopOverlayContext?.mode === "run") {
      const runNextStop = trimToNull(stopOverlayContext.nextStop);
      if (isCurrentRouteRunActive && !runNextStop) {
        return selectedPlayerNextStop;
      }
      return runNextStop;
    }
    return selectedPlayerNextStop;
  }, [isCurrentRouteRunActive, selectedPlayerNextStop, stopOverlayContext]);
  const stopOverlayAllowHighlight = useMemo(() => {
    const routeCode = stopOverlayRouteCode;
    if (!routeCode || !isRoutedRouteCode(routeCode)) return false;
    if (stopOverlayContext?.mode === "run") return true;
    return isValidVehicle(selectedPlayerVehicleValue);
  }, [selectedPlayerVehicleValue, stopOverlayContext, stopOverlayRouteCode]);
  const stopOverlayOrderedStops = useMemo(() => {
    const routeCode = stopOverlayRouteCode;
    if (!routeCode) return null;
    if (
      stopOverlayContext?.mode !== "run" &&
      selectedPlayerOrderedStops &&
      selectedPlayerRouteCode === routeCode
    ) {
      return selectedPlayerOrderedStops;
    }
    return getFallbackOrderedStopsForRoute(routeCode);
  }, [
    selectedPlayerOrderedStops,
    selectedPlayerRouteCode,
    stopOverlayContext,
    stopOverlayRouteCode,
  ]);
  const highlightedRouteCode = stopOverlayAllowHighlight ? stopOverlayRouteCode : null;

  const worldToMapSamples = useMemo<WorldToMapSample[]>(() => {
    const samples: WorldToMapSample[] = [];
    for (const player of players) {
      const worldX = player.position?.x;
      const worldZ = player.position?.y;
      const mapX = player.position?.mapX;
      const mapY = player.position?.mapY;
      if (
        typeof worldX !== "number" ||
        typeof worldZ !== "number" ||
        typeof mapX !== "number" ||
        typeof mapY !== "number"
      ) {
        continue;
      }
      if (
        !Number.isFinite(worldX) ||
        !Number.isFinite(worldZ) ||
        !Number.isFinite(mapX) ||
        !Number.isFinite(mapY)
      ) {
        continue;
      }
      if (!isLikelyNormalizedCoord(mapX) || !isLikelyNormalizedCoord(mapY)) {
        continue;
      }
      samples.push({ worldX, worldZ, mapX, mapY });
    }
    return samples;
  }, [players]);

  const worldToMapLinear = useMemo<WorldToMapLinear | null>(
    () => resolveStableWorldToMapLinear(worldToMapSamples),
    [worldToMapSamples]
  );
  const extentReady = mapReady && extent !== null;
  const playerCoordPathStats = useMemo(() => {
    let normalizedMapCoordCount = 0;
    let worldTransformCount = 0;
    let droppedCount = 0;
    for (const player of players) {
      const mapX = player.position?.mapX;
      const mapY = player.position?.mapY;
      const worldX = player.position?.x;
      const worldZ = player.position?.y;
      if (
        typeof mapX === "number" &&
        typeof mapY === "number" &&
        isLikelyNormalizedCoord(mapX) &&
        isLikelyNormalizedCoord(mapY)
      ) {
        normalizedMapCoordCount += 1;
        continue;
      }
      if (
        typeof worldX === "number" &&
        typeof worldZ === "number" &&
        Number.isFinite(worldX) &&
        Number.isFinite(worldZ)
      ) {
        worldTransformCount += 1;
        continue;
      }
      droppedCount += 1;
    }
    return { normalizedMapCoordCount, worldTransformCount, droppedCount };
  }, [players]);

  const worldPointToLngLat = useCallback(
    (point: { x: number; z: number }): [number, number] | null => {
      if (!extent) return null;
      return worldToLngLat(point, extent, {
        linear: worldToMapLinear,
        fallbackBounds: gameConfig.worldBounds,
      });
    },
    [extent, gameConfig.worldBounds, worldToMapLinear]
  );

  const worldPointToMapXY = useCallback(
    (point: { x: number; z: number }): [number, number] | null =>
      worldToMapXY(point, {
        linear: worldToMapLinear,
        fallbackBounds: gameConfig.worldBounds,
      }),
    [gameConfig.worldBounds, worldToMapLinear]
  );
  const routeStopColorByKey = useMemo(() => {
    const next = new Map<string, StopColor>();
    const orderedStops = stopOverlayOrderedStops ?? [];
    const inferNextFromSequence = stopOverlayContext?.mode !== "run";
    const currentStopRaw = stopOverlayCurrentStop;
    const nextStopRaw = stopOverlayNextStop;
    const viewingPastRun = activeRouteRunId !== null && !isCurrentRouteRunActive;

    const liveProgress = computeStopColorsFromLiveStops({
      routeStops: orderedStops,
      currentStop: currentStopRaw,
      nextStop: nextStopRaw,
      inferNextFromSequence,
    });

    let colorSequence = liveProgress.colors;
    let currentStopIndex = liveProgress.currentStopIndex;
    let nextStopIndex = liveProgress.nextStopIndex;
    let progressSource: "live-stops" | "run-points" | "deadheading" | "disabled" =
      liveProgress.isDeadheading ? "deadheading" : "live-stops";
    let runFallbackSummary:
      | {
          usedRunPointCount: number;
          visitedStopCount: number;
          lastVisitedStopIndex: number;
        }
      | null = null;

    const shouldUseRunPointFallback =
      viewingPastRun &&
      orderedStops.length > 0 &&
      !liveProgress.isDeadheading;

    if (shouldUseRunPointFallback) {
      const routeStopCoords: Array<[number, number] | null> = orderedStops.map((stopName) => {
        const stop = stopByNameKey.get(normalizeStopNameKey(stopName));
        if (!stop) return null;
        return worldPointToMapXY({ x: stop.x, z: stop.z });
      });
      const runPointCoords: Array<[number, number] | null> = activeRouteRunPoints.map((point) => {
        const mapX = typeof point.mapX === "number" ? point.mapX : null;
        const mapY = typeof point.mapY === "number" ? point.mapY : null;
        const worldX = typeof point.x === "number" ? point.x : null;
        const worldZ = typeof point.z === "number" ? point.z : null;
        if (
          mapX !== null &&
          mapY !== null &&
          Number.isFinite(mapX) &&
          Number.isFinite(mapY) &&
          isLikelyNormalizedCoord(mapX) &&
          isLikelyNormalizedCoord(mapY)
        ) {
          return [mapX, mapY];
        }
        if (
          worldX !== null &&
          worldZ !== null &&
          Number.isFinite(worldX) &&
          Number.isFinite(worldZ)
        ) {
          return worldPointToMapXY({ x: worldX, z: worldZ });
        }
        return null;
      });
      const runProgress = computeStopColorsFromRunPoints({
        routeStops: orderedStops,
        routeStopCoords,
        runPointCoords,
        snapRadius: STOP_PROGRESS_SNAP_RADIUS_NORM,
      });
      colorSequence = runProgress.colors;
      currentStopIndex = runProgress.lastVisitedStopIndex;
      nextStopIndex =
        runProgress.lastVisitedStopIndex >= 0 &&
        runProgress.lastVisitedStopIndex + 1 < orderedStops.length
          ? runProgress.lastVisitedStopIndex + 1
          : -1;
      progressSource = "run-points";
      runFallbackSummary = {
        usedRunPointCount: runProgress.usedRunPointCount,
        visitedStopCount: runProgress.visitedStopCount,
        lastVisitedStopIndex: runProgress.lastVisitedStopIndex,
      };
    }

    if (stopOverlayAllowHighlight && orderedStops.length > 0) {
      orderedStops.forEach((stopName, index) => {
        const key = normalizeStopNameKey(stopName);
        if (!key) return;
        next.set(key, colorSequence[index] ?? "grey");
      });
    } else {
      progressSource = "disabled";
    }

    if (import.meta.env.DEV && selectedUserId !== null) {
      const selectedCurrentIndex =
        currentStopIndex >= 0 ? currentStopIndex : findStopIndex(orderedStops, currentStopRaw);
      const aroundStart =
        selectedCurrentIndex >= 0 ? Math.max(0, selectedCurrentIndex - 2) : 0;
      const aroundEnd =
        selectedCurrentIndex >= 0
          ? Math.min(orderedStops.length, selectedCurrentIndex + 3)
          : Math.min(orderedStops.length, 3);
      const routeStopSample = {
        first: orderedStops.slice(0, 3),
        aroundCurrent: orderedStops.slice(aroundStart, aroundEnd),
        last: orderedStops.slice(Math.max(0, orderedStops.length - 3)),
      };
      const greenCount = colorSequence.filter((color) => color === "green").length;
      const orangeCount = colorSequence.filter((color) => color === "orange").length;
      const grayCount = colorSequence.filter((color) => color === "grey").length;
      console.debug("[stopProgress]", {
        selectedUserId,
        serverId,
        activeRouteRunId,
        mode: viewingPastRun ? "past-run" : "live",
        usedRouteCode: stopOverlayRouteCode,
        selectedRunRouteCode: trimToNull(activeRouteRun?.route_code),
        playerRouteCode: selectedPlayerRouteCode,
        playerCurrentStop: selectedPlayerCurrentStop,
        playerNextStop: selectedPlayerNextStop,
        usedCurrentStop: currentStopRaw,
        usedNextStop: nextStopRaw,
        inferNextFromSequence,
        stopsCount: orderedStops.length,
        routeStopSample,
        currentStopIndex,
        nextStopIndex,
        colorCounts: {
          green: greenCount,
          orange: orangeCount,
          gray: grayCount,
        },
        allowHighlight: stopOverlayAllowHighlight,
        source: progressSource,
        runFallback: runFallbackSummary,
      });

      if (
        orderedStops.length > 0 &&
        !liveProgress.isDeadheading &&
        liveProgress.currentStopIndex < 0 &&
        !isStopUnknown(currentStopRaw)
      ) {
        console.warn("[stopProgress] stop name did not match route list", {
          usedRouteCode: stopOverlayRouteCode,
          usedCurrentStop: currentStopRaw,
          usedNextStop: nextStopRaw,
          closestMatches: findClosestStopMatches(orderedStops, currentStopRaw, 5),
          routeStopSamples: [
            orderedStops[0] ?? null,
            orderedStops[1] ?? null,
            orderedStops[2] ?? null,
            orderedStops[orderedStops.length - 1] ?? null,
          ],
        });
      }
    }

    return next;
  }, [
    activeRouteRun?.route_code,
    activeRouteRunId,
    activeRouteRunPoints,
    isCurrentRouteRunActive,
    selectedPlayerCurrentStop,
    selectedPlayerNextStop,
    selectedPlayerRouteCode,
    selectedUserId,
    serverId,
    stopByNameKey,
    stopOverlayAllowHighlight,
    stopOverlayContext,
    stopOverlayCurrentStop,
    stopOverlayNextStop,
    stopOverlayOrderedStops,
    stopOverlayRouteCode,
    worldPointToMapXY,
  ]);

  const selectedStopKey = useMemo(() => normalizeStopNameKey(selectedStopName), [selectedStopName]);


  useEffect(() => {
    if (!import.meta.env.DEV || !extentReady) return;
    const pagePath =
      typeof window !== "undefined" ? window.location.pathname : "unknown";
    const pageContext = pagePath.startsWith("/servers/") ? "server-detail" : "dashboard";
    const logKey = [
      mapInstanceIdRef.current,
      pageContext,
      serverId ?? "none",
      playerCoordPathStats.normalizedMapCoordCount,
      playerCoordPathStats.worldTransformCount,
      playerCoordPathStats.droppedCount,
    ].join("|");
    if (lastPlayerPathLogKeyRef.current === logKey) return;
    lastPlayerPathLogKeyRef.current = logKey;
    console.debug("[map] player coordinate path stats", {
      pageContext,
      pagePath,
      serverId,
      mapInstanceId: mapInstanceIdRef.current,
      stats: playerCoordPathStats,
      worldToMapLinearPresent: worldToMapLinear !== null,
      rule:
        "Players use backend normalized mapX/mapY when available; worldToLngLat is fallback for world x/z.",
    });
  }, [extentReady, playerCoordPathStats, serverId, worldToMapLinear]);

  const featureCollection = useMemo<
    GeoJSON.FeatureCollection<GeoJSON.Point, PlayerFeatureProperties>
  >(() => {
    if (!extent) return { type: "FeatureCollection", features: [] };
    const features = players
      .map((player) => {
        const mapX = player.position?.mapX;
        const mapY = player.position?.mapY;
        const worldX = player.position?.x;
        const worldZ = player.position?.y;

        let coords: [number, number] | null = null;
        if (
          typeof mapX === "number" &&
          typeof mapY === "number" &&
          isLikelyNormalizedCoord(mapX) &&
          isLikelyNormalizedCoord(mapY)
        ) {
          coords = worldPointToLngLat({ x: mapX, z: mapY });
        } else if (
          typeof worldX === "number" &&
          typeof worldZ === "number" &&
          Number.isFinite(worldX) &&
          Number.isFinite(worldZ)
        ) {
          coords = worldPointToLngLat({ x: worldX, z: worldZ });
        }
        if (!coords) return null;
        const [lng, lat] = coords;
        const isPassenger = player.role === "Passenger" || player.team === "Passenger";
        const color = isPassenger
          ? "#ffffff"
          : getRoleColor({ team: player.team, teamColor: player.teamColor ?? null });
        return {
          type: "Feature",
          geometry: { type: "Point", coordinates: [lng, lat] },
          properties: { userId: player.userId, color },
        } as GeoJSON.Feature<GeoJSON.Point, PlayerFeatureProperties>;
      })
      .filter(Boolean) as GeoJSON.Feature<GeoJSON.Point, PlayerFeatureProperties>[];
    return { type: "FeatureCollection", features };
  }, [players, extent, worldPointToLngLat]);

  useEffect(() => {
    featureCollectionRef.current = featureCollection;
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const source = map.getSource("players") as GeoJSONSource | undefined;
    if (source) {
      source.setData(featureCollection);
    }
  }, [featureCollection, mapReady, mapRef]);

  useEffect(() => {
    const base = baseStopsFeatureCollectionRef.current;
    const styled: GeoJSON.FeatureCollection<GeoJSON.Point, StopFeatureProperties> = {
      type: "FeatureCollection",
      features: base.features.map((feature) => {
        const stopKey = normalizeStopNameKey(feature.properties.stopName ?? feature.properties.name);
        const routeStopColor = routeStopColorByKey.get(stopKey) ?? null;
        const isRouteStop = routeStopColor !== null;
        const isSelectedStop = selectedStopKey.length > 0 && stopKey === selectedStopKey;
        return {
          ...feature,
          properties: {
            ...feature.properties,
            stopName: feature.properties.stopName ?? feature.properties.name,
            isRouteStop,
            routeStopColor,
            routeCode: isRouteStop ? highlightedRouteCode : null,
            isSelectedStop,
            highlightSize: isRouteStop || isSelectedStop ? 1 : 0,
          },
        };
      }),
    };
    stopsFeatureCollectionRef.current = styled;
    lastStopsGeoJsonRef.current = styled;
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const sourceCandidate = map.getSource(STOPS_SOURCE_ID) as GeoJSONSource | undefined;
    if (sourceCandidate) {
      sourceCandidate.setData(styled);
    }
  }, [highlightedRouteCode, mapReady, mapRef, routeStopColorByKey, selectedStopKey, stopsBaseVersion]);

  const routeRunBuild = useMemo<{
    featureCollection: RouteRunFeatureCollection;
    debug: RouteRunBuildDebug;
  }>(() => {
    const emptyCollection = createEmptyRouteRunFeatureCollection();
    const emptyDebug: RouteRunBuildDebug = {
      isCurrentRun: false,
      appendedLiveTip: false,
      lastApiPointTs: null,
      liveDotTs: null,
      dotGapNormalized: null,
    };
    if (!extent || !selectedTrailKey || activeRouteRunPoints.length < 2) {
      return { featureCollection: emptyCollection, debug: emptyDebug };
    }

    const vertices: RouteRunVertex[] = [];
    let lastCoordinates: [number, number] | null = null;
    let lastApiPointTs: number | null = null;
    let lastApiPointMapXY: [number, number] | null = null;

    for (const point of activeRouteRunPoints) {
      const mapX = typeof point.mapX === "number" ? point.mapX : null;
      const mapY = typeof point.mapY === "number" ? point.mapY : null;
      const worldX = typeof point.x === "number" ? point.x : null;
      const worldZ = typeof point.z === "number" ? point.z : null;

      let lngLat: [number, number] | null = null;
      let mapXY: [number, number] | null = null;
      if (
        mapX !== null &&
        mapY !== null &&
        Number.isFinite(mapX) &&
        Number.isFinite(mapY) &&
        isLikelyNormalizedCoord(mapX) &&
        isLikelyNormalizedCoord(mapY)
      ) {
        mapXY = [mapX, mapY];
        lngLat = worldPointToLngLat({ x: mapX, z: mapY });
      } else if (
        worldX !== null &&
        worldZ !== null &&
        Number.isFinite(worldX) &&
        Number.isFinite(worldZ)
      ) {
        mapXY = worldPointToMapXY({ x: worldX, z: worldZ });
        lngLat = worldPointToLngLat({ x: worldX, z: worldZ });
      }

      if (!lngLat) continue;

      if (
        lastCoordinates &&
        Math.abs(lastCoordinates[0] - lngLat[0]) <= ZERO_SEGMENT_THRESHOLD &&
        Math.abs(lastCoordinates[1] - lngLat[1]) <= ZERO_SEGMENT_THRESHOLD
      ) {
        continue;
      }

      const speedMph =
        typeof point.speedMph === "number" && Number.isFinite(point.speedMph)
          ? point.speedMph
          : 0;
      const ts =
        typeof point.ts === "number" && Number.isFinite(point.ts)
          ? point.ts
          : 0;

      vertices.push({
        coords: lngLat,
        speedMph,
        ts,
        mapXY,
      });
      if (ts > 0) {
        lastApiPointTs = ts;
      }
      if (mapXY) {
        lastApiPointMapXY = mapXY;
      }
      lastCoordinates = lngLat;
    }

    const selectedPlayer =
      selectedUserId === null
        ? null
        : players.find((player) => player.userId === selectedUserId) ?? null;
    const liveDotMapX = selectedPlayer?.position?.mapX;
    const liveDotMapY = selectedPlayer?.position?.mapY;
    const hasLiveDotPosition =
      typeof liveDotMapX === "number" &&
      typeof liveDotMapY === "number" &&
      Number.isFinite(liveDotMapX) &&
      Number.isFinite(liveDotMapY) &&
      isLikelyNormalizedCoord(liveDotMapX) &&
      isLikelyNormalizedCoord(liveDotMapY);
    const liveDotMapXY: [number, number] | null = hasLiveDotPosition
      ? [liveDotMapX, liveDotMapY]
      : null;
    const liveDotTs = hasLiveDotPosition ? Date.now() : null;
    const shouldAppendLiveTip =
      isCurrentRouteRunActive &&
      currentRouteRun !== null &&
      currentRouteRun !== undefined &&
      isValidVehicle(currentRouteRun.vehicle) &&
      hasLiveDotPosition;
    let appendedLiveTip = false;
    if (shouldAppendLiveTip && liveDotMapXY && liveDotTs !== null) {
      const liveDotLngLat = worldPointToLngLat({
        x: liveDotMapXY[0],
        z: liveDotMapXY[1],
      });
      if (liveDotLngLat) {
        const selectedPlayerSpeed =
          typeof selectedPlayer?.speedMph === "number"
            ? selectedPlayer.speedMph
            : typeof selectedPlayer?.speed === "number"
              ? selectedPlayer.speed
              : 0;
        const speedMph = Number.isFinite(selectedPlayerSpeed)
          ? selectedPlayerSpeed
          : 0;
        const needsInsert =
          vertices.length === 0 ||
          Math.abs(vertices[vertices.length - 1].coords[0] - liveDotLngLat[0]) >
            ZERO_SEGMENT_THRESHOLD ||
          Math.abs(vertices[vertices.length - 1].coords[1] - liveDotLngLat[1]) >
            ZERO_SEGMENT_THRESHOLD;
        if (needsInsert) {
          vertices.push({
            coords: liveDotLngLat,
            speedMph,
            ts: liveDotTs,
            mapXY: liveDotMapXY,
          });
        }
        appendedLiveTip = true;
      }
    }

    if (vertices.length < 2) {
      return {
        featureCollection: emptyCollection,
        debug: {
          isCurrentRun: isCurrentRouteRunActive,
          appendedLiveTip,
          lastApiPointTs,
          liveDotTs,
          dotGapNormalized:
            liveDotMapXY && lastApiPointMapXY
              ? Math.hypot(
                  liveDotMapXY[0] - lastApiPointMapXY[0],
                  liveDotMapXY[1] - lastApiPointMapXY[1]
                )
              : null,
        },
      };
    }

    const sampledVertices = downsampleRouteRunVertices(
      vertices,
      MAX_ROUTE_RUN_SEGMENTS + 1
    );
    const features: GeoJSON.Feature<GeoJSON.LineString, RouteRunFeatureProperties>[] = [];
    for (let i = 1; i < sampledVertices.length; i += 1) {
      const start = sampledVertices[i - 1];
      const end = sampledVertices[i];
      if (
        Math.abs(start.coords[0] - end.coords[0]) <= ZERO_SEGMENT_THRESHOLD &&
        Math.abs(start.coords[1] - end.coords[1]) <= ZERO_SEGMENT_THRESHOLD
      ) {
        continue;
      }
      const avgSpeed = (start.speedMph + end.speedMph) / 2;
      features.push({
        type: "Feature",
        geometry: { type: "LineString", coordinates: [start.coords, end.coords] },
        properties: {
          runId: activeRouteRun?.id ?? null,
          routeCode: activeRouteRun?.route_code ?? null,
          speedMph: Number.isFinite(avgSpeed) ? avgSpeed : 0,
          ts: end.ts || start.ts || 0,
        },
      });
      if (features.length >= MAX_ROUTE_RUN_SEGMENTS) break;
    }

    if (features.length === 0) {
      return {
        featureCollection: emptyCollection,
        debug: {
          isCurrentRun: isCurrentRouteRunActive,
          appendedLiveTip,
          lastApiPointTs,
          liveDotTs,
          dotGapNormalized:
            liveDotMapXY && lastApiPointMapXY
              ? Math.hypot(
                  liveDotMapXY[0] - lastApiPointMapXY[0],
                  liveDotMapXY[1] - lastApiPointMapXY[1]
                )
              : null,
        },
      };
    }

    return {
      featureCollection: {
        type: "FeatureCollection",
        features,
      },
      debug: {
        isCurrentRun: isCurrentRouteRunActive,
        appendedLiveTip,
        lastApiPointTs,
        liveDotTs,
        dotGapNormalized:
          liveDotMapXY && lastApiPointMapXY
            ? Math.hypot(
                liveDotMapXY[0] - lastApiPointMapXY[0],
                liveDotMapXY[1] - lastApiPointMapXY[1]
              )
            : null,
      },
    };
  }, [
    activeRouteRun,
    activeRouteRunPoints,
    currentRouteRun,
    extent,
    isCurrentRouteRunActive,
    players,
    selectedTrailKey,
    selectedUserId,
    worldPointToLngLat,
    worldPointToMapXY,
  ]);
  const routeRunFeatureCollection = routeRunBuild.featureCollection;

  const writeRouteRunGeojson = useCallback(
    (token: number, label: string, data: RouteRunFeatureCollection) => {
      const activeToken = selectionTokenRef.current;
      const featureCount = data.features.length;
      if (import.meta.env.DEV) {
        console.debug("[route-run] setData", {
          token,
          active: activeToken,
          featureCount,
          label,
        });
      }
      if (token !== activeToken) {
        if (import.meta.env.DEV) {
          console.warn("[route-run] blocked stale write", {
            token,
            active: activeToken,
            featureCount,
            label,
          });
        }
        return false;
      }
      const map = mapRef.current;
      if (!map || !mapReady) return false;
      const sourceCandidate = map.getSource(ROUTE_RUN_SOURCE_ID);
      if (!sourceCandidate) {
        if (import.meta.env.DEV) {
          console.debug("[route-run] source missing; skipping setData", {
            token,
            active: activeToken,
            sourceId: ROUTE_RUN_SOURCE_ID,
            label,
          });
        }
        return false;
      }
      const maybeGeoJsonSource = sourceCandidate as Partial<GeoJSONSource> & {
        setData?: unknown;
      };
      if (typeof maybeGeoJsonSource.setData !== "function") {
        return false;
      }
      (maybeGeoJsonSource as GeoJSONSource).setData(data);
      return true;
    },
    [mapReady, mapRef]
  );

  const ensureRouteGuidanceSourceAndLayer = useCallback(
    (map: MapLibreMap, label: string) => {
      const lineWidthExpression: ExpressionSpecification = [
        "interpolate",
        ["linear"],
        ["zoom"],
        9,
        3,
        13,
        4,
        16,
        6,
      ];
      if (!map.getSource(ROUTE_GUIDANCE_SOURCE_ID)) {
        if (import.meta.env.DEV) {
          console.debug("[guidance] add source", {
            label,
            sourceId: ROUTE_GUIDANCE_SOURCE_ID,
            featureCount: routeGuidanceFeatureCollectionRef.current.features.length,
          });
        }
        map.addSource(ROUTE_GUIDANCE_SOURCE_ID, {
          type: "geojson",
          data: routeGuidanceFeatureCollectionRef.current,
        });
      }

      const beforeLayerId = map.getLayer(ROUTE_RUN_LAYER_ID)
        ? ROUTE_RUN_LAYER_ID
        : map.getLayer("players-dots")
          ? "players-dots"
          : undefined;

      if (!map.getLayer(ROUTE_GUIDANCE_TRAVELED_LAYER_ID)) {
        if (import.meta.env.DEV) {
          console.debug("[guidance] add layer", {
            label,
            layerId: ROUTE_GUIDANCE_TRAVELED_LAYER_ID,
            beforeLayerId: beforeLayerId ?? null,
          });
        }
        map.addLayer(
          {
            id: ROUTE_GUIDANCE_TRAVELED_LAYER_ID,
            type: "line",
            source: ROUTE_GUIDANCE_SOURCE_ID,
            filter: ["==", ["get", "segment"], "traveled"],
            layout: {
              "line-cap": "round",
              "line-join": "round",
            },
            paint: {
              "line-color": "#2f7bff",
              "line-opacity": 0.04,
              "line-width": lineWidthExpression,
            },
          },
          beforeLayerId
        );
      }

      if (!map.getLayer(ROUTE_GUIDANCE_LAYER_ID)) {
        if (import.meta.env.DEV) {
          console.debug("[guidance] add layer", {
            label,
            layerId: ROUTE_GUIDANCE_LAYER_ID,
            beforeLayerId: beforeLayerId ?? null,
          });
        }
        map.addLayer(
          {
            id: ROUTE_GUIDANCE_LAYER_ID,
            type: "line",
            source: ROUTE_GUIDANCE_SOURCE_ID,
            filter: ["==", ["get", "segment"], "remaining"],
            layout: {
              "line-cap": "round",
              "line-join": "round",
            },
            paint: {
              "line-color": "#2f7bff",
              "line-opacity": 0.85,
              "line-width": lineWidthExpression,
            },
          },
          beforeLayerId
        );
      }

      if (map.getLayer(ROUTE_GUIDANCE_TRAVELED_LAYER_ID)) {
        map.setFilter(ROUTE_GUIDANCE_TRAVELED_LAYER_ID, ["==", ["get", "segment"], "traveled"]);
        map.setPaintProperty(ROUTE_GUIDANCE_TRAVELED_LAYER_ID, "line-color", "#2f7bff");
        map.setPaintProperty(ROUTE_GUIDANCE_TRAVELED_LAYER_ID, "line-opacity", 0.04);
        map.setPaintProperty(ROUTE_GUIDANCE_TRAVELED_LAYER_ID, "line-width", lineWidthExpression);
      }
      if (map.getLayer(ROUTE_GUIDANCE_LAYER_ID)) {
        map.setFilter(ROUTE_GUIDANCE_LAYER_ID, ["==", ["get", "segment"], "remaining"]);
        map.setPaintProperty(ROUTE_GUIDANCE_LAYER_ID, "line-color", "#2f7bff");
        map.setPaintProperty(ROUTE_GUIDANCE_LAYER_ID, "line-opacity", 0.85);
        map.setPaintProperty(ROUTE_GUIDANCE_LAYER_ID, "line-width", lineWidthExpression);
      }

      if (map.getLayer(ROUTE_GUIDANCE_TRAVELED_LAYER_ID)) {
        if (map.getLayer(ROUTE_RUN_LAYER_ID)) {
          map.moveLayer(ROUTE_GUIDANCE_TRAVELED_LAYER_ID, ROUTE_RUN_LAYER_ID);
        } else if (map.getLayer("players-dots")) {
          map.moveLayer(ROUTE_GUIDANCE_TRAVELED_LAYER_ID, "players-dots");
        }
      }
      if (map.getLayer(ROUTE_GUIDANCE_LAYER_ID)) {
        if (map.getLayer(ROUTE_RUN_LAYER_ID)) {
          map.moveLayer(ROUTE_GUIDANCE_LAYER_ID, ROUTE_RUN_LAYER_ID);
        } else if (map.getLayer("players-dots")) {
          map.moveLayer(ROUTE_GUIDANCE_LAYER_ID, "players-dots");
        }
      }
    },
    []
  );

  const writeRouteGuidanceGeojson = useCallback(
    (map: MapLibreMap, label: string, data: RouteGuidanceFeatureCollection) => {
      ensureRouteGuidanceSourceAndLayer(map, `${label}:ensure`);
      const sourceCandidate = map.getSource(ROUTE_GUIDANCE_SOURCE_ID);
      if (!sourceCandidate) {
        if (import.meta.env.DEV) {
          console.warn("[guidance] source missing before setData", {
            sourceId: ROUTE_GUIDANCE_SOURCE_ID,
            label,
          });
        }
        return false;
      }
      const maybeGeoJsonSource = sourceCandidate as Partial<GeoJSONSource> & {
        setData?: unknown;
      };
      if (typeof maybeGeoJsonSource.setData !== "function") {
        if (import.meta.env.DEV) {
          console.warn("[guidance] source is not geojson", {
            sourceId: ROUTE_GUIDANCE_SOURCE_ID,
            label,
          });
        }
        return false;
      }
      (maybeGeoJsonSource as GeoJSONSource).setData(data);
      return true;
    },
    [ensureRouteGuidanceSourceAndLayer]
  );

  useEffect(() => {
    const empty = createEmptyRouteRunFeatureCollection();
    routeRunFeatureCollectionRef.current = empty;
    writeRouteRunGeojson(activeSelectionToken, "selection-clear", empty);
  }, [activeSelectionToken, writeRouteRunGeojson]);

  useEffect(() => {
    routeRunFeatureCollectionRef.current = routeRunFeatureCollection;
    writeRouteRunGeojson(activeSelectionToken, "run-update", routeRunFeatureCollection);
  }, [activeSelectionToken, routeRunFeatureCollection, writeRouteRunGeojson]);

  useEffect(() => {
    if (!import.meta.env.DEV) return;
    if (!routeRunBuild.debug.isCurrentRun) return;
    console.debug("[route-run] live tip sync", {
      serverId,
      userId: selectedUserId,
      runId: activeRouteRunId,
      lastApiPointTs: routeRunBuild.debug.lastApiPointTs,
      liveDotTs: routeRunBuild.debug.liveDotTs ?? Date.now(),
      dotGapNormalized: routeRunBuild.debug.dotGapNormalized,
      appendedLiveTip: routeRunBuild.debug.appendedLiveTip,
    });
  }, [
    activeRouteRunId,
    routeRunBuild.debug.appendedLiveTip,
    routeRunBuild.debug.dotGapNormalized,
    routeRunBuild.debug.isCurrentRun,
    routeRunBuild.debug.lastApiPointTs,
    routeRunBuild.debug.liveDotTs,
    selectedUserId,
    serverId,
  ]);

  useEffect(() => {
    const nextToken = routeGuidanceLoadTokenRef.current + 1;
    routeGuidanceLoadTokenRef.current = nextToken;
    const map = mapRef.current;

    const clearGuidance = (reason: string) => {
      const empty = createEmptyRouteGuidanceFeatureCollection();
      routeGuidanceFeatureCollectionRef.current = empty;
      routeGuidanceActiveKeyRef.current = null;
      if (map && mapReady) {
        writeRouteGuidanceGeojson(map, `clear:${reason}`, empty);
      }
      if (import.meta.env.DEV) {
        console.debug("[guidance] cleared", {
          reason,
          selectedUserId,
        });
      }
    };

    if (selectedUserId === null || !selectedPlayer || !mapReady || !map) {
      clearGuidance("no-selected-player");
      return;
    }

    const routeCode = guidanceRouteCode ?? "";
    const shouldRequireLiveVehicle = activeRouteRunId === null;
    const invalidRouteLabel = routeCode.trim().toLowerCase() === "not in vehicle";
    if (!isRoutedRouteCode(routeCode) || invalidRouteLabel) {
      clearGuidance("invalid-route-code");
      return;
    }
    if (shouldRequireLiveVehicle && !isValidVehicle(selectedPlayerVehicleValue)) {
      clearGuidance("invalid-vehicle");
      return;
    }
    if (!extent) {
      clearGuidance("extent-unavailable");
      return;
    }

    const guidanceRunId = activeRouteRun?.id ?? activeRouteRunId ?? "live";
    const guidanceKey = `${serverId ?? "none"}:${selectedUserId}:${routeCode}:${guidanceRunId}`;
    if (routeGuidanceActiveKeyRef.current !== guidanceKey) {
      routeGuidanceActiveKeyRef.current = guidanceKey;
      routeGuidanceProgressByUserRef.current.set(guidanceKey, 0);
      routeGuidanceProcessedTrailCountRef.current.set(guidanceKey, 0);
    }

    let cancelled = false;
      void (async () => {
        const loadedGuidancePath = await loadRouteGuidancePath(routeCode, {
          extent,
          linear: worldToMapLinear,
          fallbackBounds: gameConfig.worldBounds,
          routePathAssetPath: gameConfig.routePathAssetPath,
        });
      if (cancelled) return;
      if (nextToken !== routeGuidanceLoadTokenRef.current) {
        if (import.meta.env.DEV) {
          console.debug("[guidance] blocked stale load", {
            routeCode,
            token: nextToken,
            activeToken: routeGuidanceLoadTokenRef.current,
          });
        }
        return;
      }

      if (!loadedGuidancePath) {
        const empty = createEmptyRouteGuidanceFeatureCollection();
        routeGuidanceFeatureCollectionRef.current = empty;
        const activeMap = mapRef.current;
        if (activeMap && mapReady) {
          writeRouteGuidanceGeojson(activeMap, `route:${routeCode}:missing`, empty);
        }
        if (import.meta.env.DEV) {
          console.debug("[guidance] no route file", {
            routeCode,
            selectedUserId,
          });
        }
        return;
      }

      const points = loadedGuidancePath.points;
      const previousProgressSnapshot: GuidanceProgressSnapshot = {
        progress: routeGuidanceProgressByUserRef.current.get(guidanceKey) ?? 0,
        processedTrailCount:
          routeGuidanceProcessedTrailCountRef.current.get(guidanceKey) ?? 0,
      };
      let nextProgressSnapshot = previousProgressSnapshot;

      if (allowRouteClearing) {
        const sliceStart = Math.max(
          0,
          Math.min(previousProgressSnapshot.processedTrailCount, activeRouteRunPoints.length)
        );
        const newTrailPoints = activeRouteRunPoints.slice(sliceStart);
        const snapSamples: GuidanceTrailSample[] = [];
        for (const point of newTrailPoints) {
          const mapX = typeof point.mapX === "number" ? point.mapX : null;
          const mapY = typeof point.mapY === "number" ? point.mapY : null;
          const worldX = typeof point.x === "number" ? point.x : null;
          const worldZ = typeof point.z === "number" ? point.z : null;
          let sampleMapXY: [number, number] | null = null;
          let sampleLngLat: [number, number] | null = null;

          if (
            mapX !== null &&
            mapY !== null &&
            Number.isFinite(mapX) &&
            Number.isFinite(mapY) &&
            isLikelyNormalizedCoord(mapX) &&
            isLikelyNormalizedCoord(mapY)
          ) {
            sampleMapXY = [mapX, mapY];
            sampleLngLat = worldPointToLngLat({ x: mapX, z: mapY });
          } else if (
            worldX !== null &&
            worldZ !== null &&
            Number.isFinite(worldX) &&
            Number.isFinite(worldZ)
          ) {
            sampleMapXY = worldPointToMapXY({ x: worldX, z: worldZ });
            sampleLngLat = worldPointToLngLat({ x: worldX, z: worldZ });
          }
          if (!sampleMapXY && !sampleLngLat) continue;
          snapSamples.push({
            mapXY: sampleMapXY,
            lngLat: sampleLngLat,
          });
        }

        const snapResult = snapProgressIndex(
          points,
          snapSamples,
          previousProgressSnapshot.progress
        );
        const incomingSnapshot: GuidanceProgressSnapshot = {
          progress: snapResult.progress,
          processedTrailCount: activeRouteRunPoints.length,
        };
        nextProgressSnapshot = mergeProgressSnapshots(
          previousProgressSnapshot,
          incomingSnapshot
        );
        routeGuidanceProgressByUserRef.current.set(
          guidanceKey,
          nextProgressSnapshot.progress
        );
        routeGuidanceProcessedTrailCountRef.current.set(
          guidanceKey,
          nextProgressSnapshot.processedTrailCount
        );

        if (import.meta.env.DEV) {
          console.debug("[guidance] progress", {
            routeCode,
            mode: guidanceViewingMode,
            runId: guidanceRunId,
            allowRouteClearing,
            currentStop: guidanceCurrentStop,
            checkedPoints: snapResult.checkedPoints,
            snappedPoints: snapResult.snappedPoints,
            maxSnappedDistance:
              snapResult.maxSnappedDistance === null
                ? null
                : Number(snapResult.maxSnappedDistance.toFixed(6)),
            threshold: snapResult.threshold,
            previousProgress: Number(previousProgressSnapshot.progress.toFixed(3)),
            nextProgress: Number(nextProgressSnapshot.progress.toFixed(3)),
            updated:
              nextProgressSnapshot.progress >
              previousProgressSnapshot.progress + 1e-6,
          });
        }
      } else {
        routeGuidanceProgressByUserRef.current.set(guidanceKey, 0);
        routeGuidanceProcessedTrailCountRef.current.set(guidanceKey, 0);
        nextProgressSnapshot = { progress: 0, processedTrailCount: 0 };
      }

      const payloadFeatures: GeoJSON.Feature<
        GeoJSON.LineString,
        RouteGuidanceFeatureProperties
      >[] = [];
      if (allowRouteClearing) {
        const split = splitLineByIndex(points, nextProgressSnapshot.progress);
        if (split.traveled.length >= 2) {
          payloadFeatures.push({
            type: "Feature",
            geometry: {
              type: "LineString",
              coordinates: split.traveled,
            },
            properties: {
              routeCode: loadedGuidancePath.routeCode,
              sourcePath: loadedGuidancePath.sourcePath,
              pointCount: split.traveled.length,
              segment: "traveled",
              clearing: true,
              progress: nextProgressSnapshot.progress,
            },
          });
        }
        if (split.remaining.length >= 2) {
          payloadFeatures.push({
            type: "Feature",
            geometry: {
              type: "LineString",
              coordinates: split.remaining,
            },
            properties: {
              routeCode: loadedGuidancePath.routeCode,
              sourcePath: loadedGuidancePath.sourcePath,
              pointCount: split.remaining.length,
              segment: "remaining",
              clearing: true,
              progress: nextProgressSnapshot.progress,
            },
          });
        }
      } else {
        const fullCoordinates = points.map((point) => point.lngLat);
        if (fullCoordinates.length >= 2) {
          payloadFeatures.push({
            type: "Feature",
            geometry: {
              type: "LineString",
              coordinates: fullCoordinates,
            },
            properties: {
              routeCode: loadedGuidancePath.routeCode,
              sourcePath: loadedGuidancePath.sourcePath,
              pointCount: fullCoordinates.length,
              segment: "remaining",
              clearing: false,
              progress: 0,
            },
          });
        }
      }
      const payload: RouteGuidanceFeatureCollection =
        payloadFeatures.length > 0
          ? {
              type: "FeatureCollection",
              features: payloadFeatures,
            }
          : createEmptyRouteGuidanceFeatureCollection();

      routeGuidanceFeatureCollectionRef.current = payload;
      const activeMap = mapRef.current;
      if (activeMap && mapReady) {
        writeRouteGuidanceGeojson(activeMap, `route:${routeCode}`, payload);
      }
      if (import.meta.env.DEV) {
        const allLongitudes = points.map((point) => point.lngLat[0]);
        const allLatitudes = points.map((point) => point.lngLat[1]);
        console.debug("[guidance] routeCode loaded", {
          routeCode,
          mode: guidanceViewingMode,
          runId: guidanceRunId,
          allowRouteClearing,
          currentStop: guidanceCurrentStop,
          points: points.length,
          sourcePath: loadedGuidancePath.sourcePath,
          bbox: {
            minLng: Math.min(...allLongitudes),
            maxLng: Math.max(...allLongitudes),
            minLat: Math.min(...allLatitudes),
            maxLat: Math.max(...allLatitudes),
          },
        });
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [
    activeRouteRun?.id,
    activeRouteRunId,
    activeRouteRunPoints,
    allowRouteClearing,
    extent,
    guidanceCurrentStop,
    guidanceRouteCode,
    guidanceViewingMode,
    mapReady,
    mapRef,
    selectedPlayer,
    selectedPlayerVehicleValue,
    selectedUserId,
    serverId,
    worldPointToLngLat,
    worldPointToMapXY,
    worldToMapLinear,
    writeRouteGuidanceGeojson,
  ]);

  const getStopsPreferredBeforeLayerId = useCallback((map: MapLibreMap): string | null => {
    if (map.getLayer("players-dots")) {
      return "players-dots";
    }
    const layers = map.getStyle()?.layers ?? [];
    const fallbackSymbol = layers.find(
      (layer) => layer.id !== STOPS_LAYER_ID && layer.type === "symbol"
    );
    return fallbackSymbol?.id ?? null;
  }, []);

  const getStopsLayerOrderSnapshot = useCallback((map: MapLibreMap) => {
    const layers = map.getStyle()?.layers ?? [];
    const stopsLayerIndex = layers.findIndex((layer) => layer.id === STOPS_LAYER_ID);
    const playersLayerIndex = layers.findIndex((layer) => layer.id === "players-dots");
    const basemapMaxIndex = layers.reduce((maxIndex, layer, index) => {
      const isBasemapLayer =
        layer.id === "bg" ||
        layer.id.startsWith("base-") ||
        layer.type === "background" ||
        layer.type === "raster";
      return isBasemapLayer ? Math.max(maxIndex, index) : maxIndex;
    }, -1);
    const beforeLayerIds =
      stopsLayerIndex >= 0
        ? layers
            .slice(Math.max(0, stopsLayerIndex - 5), stopsLayerIndex)
            .map((layer) => `${layer.id}:${layer.type}`)
        : [];
    const afterLayerIds =
      stopsLayerIndex >= 0
        ? layers
            .slice(stopsLayerIndex + 1, Math.min(layers.length, stopsLayerIndex + 6))
            .map((layer) => `${layer.id}:${layer.type}`)
        : [];
    const isAboveBasemap = stopsLayerIndex >= 0 && stopsLayerIndex > basemapMaxIndex;
    const isBelowPlayers =
      stopsLayerIndex >= 0 &&
      (playersLayerIndex < 0 || stopsLayerIndex < playersLayerIndex);

    return {
      stopsLayerIndex,
      playersLayerIndex,
      basemapMaxIndex,
      layerCount: layers.length,
      beforeLayerIds,
      afterLayerIds,
      isAboveBasemap,
      isBelowPlayers,
    };
  }, []);

  const logStopsLayerOrder = useCallback(
    (map: MapLibreMap, label: string, options?: { force?: boolean; beforeLayerId?: string | null }) => {
      if (!import.meta.env.DEV) return;
      const snapshot = getStopsLayerOrderSnapshot(map);
      const logKey = [
        label,
        snapshot.stopsLayerIndex,
        snapshot.playersLayerIndex,
        snapshot.basemapMaxIndex,
        snapshot.layerCount,
        snapshot.beforeLayerIds.join("|"),
        snapshot.afterLayerIds.join("|"),
        options?.beforeLayerId ?? "none",
      ].join("|");
      if (!options?.force && lastStopsLayerOrderLogKeyRef.current === logKey) {
        return;
      }
      lastStopsLayerOrderLogKeyRef.current = logKey;
      console.debug("[stops] layer-order", {
        label,
        beforeLayerId: options?.beforeLayerId ?? null,
        ...snapshot,
      });
    },
    [getStopsLayerOrderSnapshot]
  );

  const ensureStopsLayerOrder = useCallback(
    (map: MapLibreMap, label: string) => {
      if (!map.getLayer(STOPS_LAYER_ID)) return;
      const beforeLayerId = getStopsPreferredBeforeLayerId(map);
      const snapshot = getStopsLayerOrderSnapshot(map);
      const expectedIndex =
        beforeLayerId && snapshot.layerCount > 0
          ? (() => {
              const beforeIndex = (map.getStyle()?.layers ?? []).findIndex(
                (layer) => layer.id === beforeLayerId
              );
              return beforeIndex > 0 ? beforeIndex - 1 : beforeIndex;
            })()
          : snapshot.layerCount - 1;
      const shouldMove =
        snapshot.stopsLayerIndex >= 0 &&
        expectedIndex >= 0 &&
        snapshot.stopsLayerIndex !== expectedIndex;
      if (shouldMove) {
        try {
          if (beforeLayerId && map.getLayer(beforeLayerId)) {
            map.moveLayer(STOPS_LAYER_ID, beforeLayerId);
          } else {
            map.moveLayer(STOPS_LAYER_ID);
          }
          if (import.meta.env.DEV) {
            console.debug("[stops] move layer", {
              label,
              layerId: STOPS_LAYER_ID,
              beforeLayerId,
            });
          }
        } catch (error) {
          if (import.meta.env.DEV) {
            console.warn("[stops] moveLayer failed", {
              label,
              layerId: STOPS_LAYER_ID,
              beforeLayerId,
              error: error instanceof Error ? error.message : String(error),
            });
          }
        }
      }
      logStopsLayerOrder(map, `${label}:order`, {
        force: shouldMove,
        beforeLayerId,
      });
    },
    [getStopsLayerOrderSnapshot, getStopsPreferredBeforeLayerId, logStopsLayerOrder]
  );

  const runStopsHealthCheck = useCallback(
    (map: MapLibreMap, label: string) => {
      if (!import.meta.env.DEV) return;
      const source = map.getSource(STOPS_SOURCE_ID);
      const layer = map.getLayer(STOPS_LAYER_ID);
      const visibility = layer
        ? map.getLayoutProperty(STOPS_LAYER_ID, "visibility")
        : "missing";
      const featureCount = lastStopsGeoJsonRef.current.features.length;
      const radius = layer ? map.getPaintProperty(STOPS_LAYER_ID, "circle-radius") : null;
      const opacity = layer ? map.getPaintProperty(STOPS_LAYER_ID, "circle-opacity") : null;
      const color = layer ? map.getPaintProperty(STOPS_LAYER_ID, "circle-color") : null;
      const filter = layer ? map.getFilter(STOPS_LAYER_ID) : null;
      const renderedInViewport = layer
        ? map.queryRenderedFeatures(undefined, { layers: [STOPS_LAYER_ID] }).length
        : 0;
      const centerPoint = new maplibregl.Point(
        map.getContainer().clientWidth / 2,
        map.getContainer().clientHeight / 2
      );
      const centerHits = layer
        ? map.queryRenderedFeatures(centerPoint, { layers: [STOPS_LAYER_ID] }).length
        : 0;
      const zoom = map.getZoom();
      const minzoom = layer?.minzoom ?? 0;
      const maxzoom = layer?.maxzoom ?? 24;
      const zoomInRange = zoom >= minzoom && zoom <= maxzoom;
      const orderSnapshot = getStopsLayerOrderSnapshot(map);
      console.debug("[stops] health", {
        label,
        sourceExists: source !== undefined,
        layerExists: layer !== undefined,
        visibility,
        zoom,
        minzoom,
        maxzoom,
        zoomInRange,
        filter,
        circleRadius: radius,
        circleOpacity: opacity,
        circleColor: color,
        payloadFeatureCount: featureCount,
        renderedInViewport,
        renderedAtViewportCenter: centerHits,
        enabledSetting: showStopsRef.current,
        stopsLayerIndex: orderSnapshot.stopsLayerIndex,
        playersLayerIndex: orderSnapshot.playersLayerIndex,
        basemapMaxIndex: orderSnapshot.basemapMaxIndex,
        orderIsAboveBasemap: orderSnapshot.isAboveBasemap,
        orderIsBelowPlayers: orderSnapshot.isBelowPlayers,
        layersBefore: orderSnapshot.beforeLayerIds,
        layersAfter: orderSnapshot.afterLayerIds,
      });
      logStopsLayerOrder(map, `${label}:health`);

      if (!showStopsRef.current) {
        lastStopsFailKeyRef.current = null;
        return;
      }

      const failReasons: string[] = [];
      if (!source) failReasons.push("source-missing");
      if (!layer) failReasons.push("layer-missing");
      if (visibility !== "visible") failReasons.push(`visibility-${String(visibility)}`);
      if (featureCount === 0) failReasons.push("payload-empty");
      if (!zoomInRange) failReasons.push("zoom-out-of-layer-range");
      if (filter && Array.isArray(filter) && filter.length > 0) failReasons.push("layer-filter-present");
      if (featureCount > 0 && renderedInViewport === 0) failReasons.push("no-rendered-features-in-viewport");
      if (layer && !orderSnapshot.isAboveBasemap) failReasons.push("layer-order-under-basemap");
      if (layer && !orderSnapshot.isBelowPlayers) failReasons.push("layer-order-not-below-players");

      if (failReasons.length > 0) {
        const failKey = `${failReasons.join("|")}|${featureCount}|${renderedInViewport}|${String(visibility)}`;
        if (lastStopsFailKeyRef.current !== failKey) {
          lastStopsFailKeyRef.current = failKey;
          console.error("[stops] FAIL enabled-but-not-rendering", {
            label,
            reasons: failReasons,
            sourceExists: source !== undefined,
            layerExists: layer !== undefined,
            visibility,
            zoom,
            minzoom,
            maxzoom,
            filter,
            payloadFeatureCount: featureCount,
            renderedInViewport,
            renderedAtViewportCenter: centerHits,
            stopsLayerIndex: orderSnapshot.stopsLayerIndex,
            playersLayerIndex: orderSnapshot.playersLayerIndex,
            basemapMaxIndex: orderSnapshot.basemapMaxIndex,
            layersBefore: orderSnapshot.beforeLayerIds,
            layersAfter: orderSnapshot.afterLayerIds,
          });
        }
      } else {
        lastStopsFailKeyRef.current = null;
      }
    },
    [getStopsLayerOrderSnapshot, logStopsLayerOrder]
  );

  const devLogStopsSourceWrite = useCallback(
    (
      label: string,
      data: GeoJSON.FeatureCollection<GeoJSON.Point, StopFeatureProperties>
    ) => {
      if (!import.meta.env.DEV) return;
      const sample = data.features.slice(0, 3).map((feature) => ({
        name: feature.properties.name,
        coordinates: feature.geometry.coordinates,
      }));
      const firstColor =
        data.features.length > 0 ? data.features[0].properties.routeStopColor ?? null : null;
      const firstProperties =
        data.features.length > 0 ? data.features[0].properties : null;
      const selectionToken = selectionTokenRef.current;
      console.debug("[stops:setData]", {
        label,
        featureCount: data.features.length,
        firstRouteStopColor: firstColor,
        firstProperties,
        selectionToken,
        firstCoordinates: sample,
        timestamp: new Date().toISOString(),
      });
    },
    []
  );

  const ensureStopsSourceAndLayer = useCallback(
    (map: MapLibreMap, label: string) => {
      const stopsCircleRadiusExpression: ExpressionSpecification = [
        "interpolate",
        ["linear"],
        ["zoom"],
        9,
        [
          "case",
          ["boolean", ["get", "isSelectedStop"], false],
          5,
          ["boolean", ["get", "isRouteStop"], false],
          3.75,
          2.25,
        ],
        13,
        [
          "case",
          ["boolean", ["get", "isSelectedStop"], false],
          7,
          ["boolean", ["get", "isRouteStop"], false],
          5.75,
          3.25,
        ],
        16,
        [
          "case",
          ["boolean", ["get", "isSelectedStop"], false],
          8.5,
          ["boolean", ["get", "isRouteStop"], false],
          7.25,
          4,
        ],
      ];

      if (!map.getSource(STOPS_SOURCE_ID)) {
        if (import.meta.env.DEV) {
          console.debug("[stops] add source", {
            label,
            sourceId: STOPS_SOURCE_ID,
            featureCount: stopsFeatureCollectionRef.current.features.length,
          });
        }
        map.addSource(STOPS_SOURCE_ID, {
          type: "geojson",
          data: stopsFeatureCollectionRef.current,
        });
      }

      if (!map.getLayer(STOPS_LAYER_ID)) {
        const beforeLayerId = getStopsPreferredBeforeLayerId(map);
        if (import.meta.env.DEV) {
          console.debug("[stops] add layer", {
            label,
            layerId: STOPS_LAYER_ID,
            beforeId: beforeLayerId,
          });
        }
        const stopsLayerConfig: maplibregl.CircleLayerSpecification = {
          id: STOPS_LAYER_ID,
          type: "circle",
          source: STOPS_SOURCE_ID,
          minzoom: 0,
          maxzoom: 24,
          layout: {
            visibility: showStopsRef.current ? "visible" : "none",
          },
          paint: {
            "circle-radius": stopsCircleRadiusExpression,
            "circle-color": [
              "case",
              ["boolean", ["get", "isSelectedStop"], false],
              stopSelectColor,
              ["==", ["get", "routeStopColor"], "green"],
              routeStopPassedColor,
              ["==", ["get", "routeStopColor"], "orange"],
              routeStopNextColor,
              ["==", ["get", "routeStopColor"], "grey"],
              routeStopFutureColor,
              stopFillColor,
            ],
            "circle-stroke-color": [
              "case",
              ["boolean", ["get", "isSelectedStop"], false],
              stopSelectStrokeColor,
              ["boolean", ["get", "isRouteStop"], false],
              routeStopStrokeColor,
              stopStrokeColor,
            ],
            "circle-stroke-width": 1.25,
            "circle-opacity": 0.92,
          },
        };
        if (beforeLayerId) {
          map.addLayer(stopsLayerConfig, beforeLayerId);
        } else {
          map.addLayer(stopsLayerConfig);
        }
        logStopsLayerOrder(map, `${label}:post-add`, {
          force: true,
          beforeLayerId,
        });
      }

      if (map.getLayer(STOPS_LAYER_ID)) {
        map.setLayoutProperty(
          STOPS_LAYER_ID,
          "visibility",
          showStopsRef.current ? "visible" : "none"
        );
        map.setPaintProperty(STOPS_LAYER_ID, "circle-radius", stopsCircleRadiusExpression);
        map.setPaintProperty(STOPS_LAYER_ID, "circle-color", [
          "case",
          ["boolean", ["get", "isSelectedStop"], false],
          stopSelectColor,
          ["==", ["get", "routeStopColor"], "green"],
          routeStopPassedColor,
          ["==", ["get", "routeStopColor"], "orange"],
          routeStopNextColor,
          ["==", ["get", "routeStopColor"], "grey"],
          routeStopFutureColor,
          stopFillColor,
        ]);
        map.setPaintProperty(STOPS_LAYER_ID, "circle-stroke-color", [
          "case",
          ["boolean", ["get", "isSelectedStop"], false],
          stopSelectStrokeColor,
          ["boolean", ["get", "isRouteStop"], false],
          routeStopStrokeColor,
          stopStrokeColor,
        ]);
        map.setPaintProperty(STOPS_LAYER_ID, "circle-opacity", 0.92);
        map.setPaintProperty(STOPS_LAYER_ID, "circle-stroke-width", 1.25);
        map.setFilter(STOPS_LAYER_ID, null);
        ensureStopsLayerOrder(map, label);
      }
    },
    [
      ensureStopsLayerOrder,
      getStopsPreferredBeforeLayerId,
      logStopsLayerOrder,
      routeStopFutureColor,
      routeStopNextColor,
      routeStopPassedColor,
      routeStopStrokeColor,
      stopFillColor,
      stopSelectColor,
      stopSelectStrokeColor,
      stopStrokeColor,
    ]
  );

  const writeStopsSourceData = useCallback(
    (
      map: MapLibreMap,
      label: string,
      stackTag: string,
      data: GeoJSON.FeatureCollection<GeoJSON.Point, StopFeatureProperties>
    ) => {
      ensureStopsSourceAndLayer(map, `${label}:ensure`);
      const sourceCandidate = map.getSource(STOPS_SOURCE_ID);
      if (!sourceCandidate) {
        if (import.meta.env.DEV) {
          console.warn("[stops] source missing before setData", {
            sourceId: STOPS_SOURCE_ID,
            label,
            stackTag,
            mapInstanceId: mapInstanceIdRef.current,
          });
          runStopsHealthCheck(map, `${label}:source-missing`);
        }
        return false;
      }
      const maybeGeoJsonSource = sourceCandidate as Partial<GeoJSONSource> & {
        setData?: unknown;
      };
      if (typeof maybeGeoJsonSource.setData !== "function") {
        if (import.meta.env.DEV) {
          console.warn("[stops] source is not a GeoJSON source", {
            sourceId: STOPS_SOURCE_ID,
            label,
            stackTag,
            sourceType: (sourceCandidate as { type?: unknown }).type ?? "unknown",
          });
        }
        return false;
      }
      const finiteFeatures = data.features.filter((feature) => {
        const [lng, lat] = feature.geometry.coordinates;
        return Number.isFinite(lng) && Number.isFinite(lat);
      });
      const rangeFeatures = finiteFeatures.filter((feature) => {
        const [lng, lat] = feature.geometry.coordinates;
        return lng >= -180 && lng <= 180 && lat >= -90 && lat <= 90;
      });
      if (import.meta.env.DEV && data.features.length === 0) {
        console.warn("[stops] setData payload has zero features", {
          label,
          stackTag,
        });
      }
      if (import.meta.env.DEV && finiteFeatures.length !== data.features.length) {
        console.warn("[stops] dropped non-finite coordinates before setData", {
          label,
          stackTag,
          total: data.features.length,
          finite: finiteFeatures.length,
        });
      }
      if (import.meta.env.DEV && rangeFeatures.length !== finiteFeatures.length) {
        console.warn("[stops] dropped out-of-range lng/lat before setData", {
          label,
          stackTag,
          finite: finiteFeatures.length,
          inRange: rangeFeatures.length,
        });
      }
      const payload: GeoJSON.FeatureCollection<GeoJSON.Point, StopFeatureProperties> =
        rangeFeatures.length === data.features.length
          ? data
          : {
              type: "FeatureCollection",
              features: rangeFeatures,
            };
      devLogStopsSourceWrite(`${label}:${stackTag}`, payload);
      (maybeGeoJsonSource as GeoJSONSource).setData(payload);
      lastStopsGeoJsonRef.current = payload;
      runStopsHealthCheck(map, `${label}:after-setData`);
      return true;
    },
    [devLogStopsSourceWrite, ensureStopsSourceAndLayer, runStopsHealthCheck]
  );

  useEffect(() => {
    if (!extentReady || !extent) return;
    const pagePath =
      typeof window !== "undefined" ? window.location.pathname : "unknown";
    const pageContext = pagePath.startsWith("/servers/") ? "server-detail" : "dashboard";
    const overlayCoordSpace = getOverlayCoordSpace(extent);
    const linearKey = formatLinearKey(worldToMapLinear);
    const extentKey = [
      extent.minLng.toFixed(EXTENT_KEY_PRECISION),
      extent.maxLng.toFixed(EXTENT_KEY_PRECISION),
      extent.minLat.toFixed(EXTENT_KEY_PRECISION),
      extent.maxLat.toFixed(EXTENT_KEY_PRECISION),
    ].join("|");
    const stopsBuildKey = extentKey;

    if (stopsBuiltExtentKeyRef.current === stopsBuildKey) return;

    const nextDepsSnapshot: StopsBuildDepsSnapshot = {
      extentKey,
      linearKey,
      extentReady,
      mapReady,
      mapInstanceId: mapInstanceIdRef.current,
      pagePath,
      serverId: serverId ?? null,
    };
    const previousDepsSnapshot = stopsBuildDepsRef.current;
    const changedDeps: string[] = previousDepsSnapshot
      ? (Object.keys(nextDepsSnapshot) as Array<keyof StopsBuildDepsSnapshot>)
          .filter((key) => previousDepsSnapshot[key] !== nextDepsSnapshot[key])
          .map((key) => key)
      : ["initial"];
    stopsBuildDepsRef.current = nextDepsSnapshot;

    const previousExtentKey = stopsBuiltExtentKeyRef.current;
    stopsBuiltExtentKeyRef.current = stopsBuildKey;
    stopsBuildCountRef.current += 1;
    const buildCount = stopsBuildCountRef.current;
    if (import.meta.env.DEV && buildCount > 1) {
      console.warn("[map] stops geojson rebuilt more than once", {
        stackLabel: "extent-key-changed",
        buildCount,
        changedDeps,
        previousExtentKey,
        nextExtentKey: extentKey,
      });
    }

    if (import.meta.env.DEV) {
      console.debug("[map] stops build start", {
        buildCount,
        changedDeps,
        pageContext,
        pagePath,
        serverId,
        mapInstanceId: mapInstanceIdRef.current,
        extent,
        overlayCoordSpace,
        worldToMapLinearPresent: worldToMapLinear !== null,
        linearKey,
      });
    }

    const toStopLngLat = (point: { x: number; z: number }) =>
      worldToLngLat(point, extent, {
        linear: null,
        fallbackBounds: gameConfig.worldBounds,
      });
    const built = buildStopsGeoJson(toStopLngLat);
    const sampledStopConversions = stopsWorld.slice(0, 10).map((stop) => ({
      name: stop.name,
      world: { x: stop.x, z: stop.z },
      converted: toStopLngLat({ x: stop.x, z: stop.z }),
    }));

    if (import.meta.env.DEV) {
      console.debug("[stops] build features count", {
        featureCount: built.features.length,
        firstCoordinates: built.features.slice(0, 2).map((feature) => feature.geometry.coordinates),
        timestamp: new Date().toISOString(),
      });
      if (built.features.length === 0) {
        console.error("[stops] build produced zero features", {
          sourceDataset: "src/assets/stops.json",
          datasetCount: stopsWorld.length,
          reason: "all-stops-dropped-or-empty-dataset",
        });
      }
    }

    const hasOutOfRangeFeature = built.features.some((feature) => {
      const [lng, lat] = feature.geometry.coordinates;
      if (!Number.isFinite(lng) || !Number.isFinite(lat)) return true;
      if (overlayCoordSpace === "normalized") {
        return (
          lng < COORD_ASSERT_MIN ||
          lng > COORD_ASSERT_MAX ||
          lat < COORD_ASSERT_MIN ||
          lat > COORD_ASSERT_MAX
        );
      }
      return (
        lng < extent.minLng - STOPS_RANGE_EPSILON ||
        lng > extent.maxLng + STOPS_RANGE_EPSILON ||
        lat < extent.minLat - STOPS_RANGE_EPSILON ||
        lat > extent.maxLat + STOPS_RANGE_EPSILON
      );
    });
    if (hasOutOfRangeFeature && import.meta.env.DEV) {
      console.warn("[stops] coordinates out of expected overlay range", {
        overlayCoordSpace,
        extent,
        sampledStopConversions,
        sample: built.features.slice(0, 3).map((feature) => ({
          name: feature.properties.name,
          coordinates: feature.geometry.coordinates,
        })),
      });
    }

    baseStopsFeatureCollectionRef.current = built;
    stopsFeatureCollectionRef.current = built;
    lastStopsGeoJsonRef.current = built;
    setStopsBaseVersion((current) => current + 1);
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const stackTag = `mapInstance:${mapInstanceIdRef.current}|extentKey:${extentKey}|buildCount:${buildCount}`;
    writeStopsSourceData(map, "effect:setData", stackTag, built);
  }, [
    extentReady,
    extent,
    mapReady,
    mapRef,
    serverId,
    worldToMapLinear,
    writeStopsSourceData,
  ]);

  useEffect(() => {
    if (!import.meta.env.DEV) return;
    if (!extent || didLogWorldToLngLatSampleRef.current) return;

    const sampleStop = stopsWorld[0];
    if (!sampleStop) return;

    const stopLngLat = worldToLngLat(
      { x: sampleStop.x, z: sampleStop.z },
      extent,
      {
        linear: null,
        fallbackBounds: gameConfig.worldBounds,
      }
    );
    if (!stopLngLat) return;

    const withinBounds = (lngLat: [number, number]) =>
      lngLat[0] >= extent.minLng &&
      lngLat[0] <= extent.maxLng &&
      lngLat[1] >= extent.minLat &&
      lngLat[1] <= extent.maxLat;

    const samplePlayer = players.find((player) => {
      const mapX = player.position?.mapX;
      const mapY = player.position?.mapY;
      if (
        typeof mapX !== "number" ||
        typeof mapY !== "number" ||
        !isLikelyNormalizedCoord(mapX) ||
        !isLikelyNormalizedCoord(mapY)
      ) {
        return false;
      }
      return true;
    });

    const samplePlayerPoint =
      samplePlayer &&
      Number.isFinite(samplePlayer.position?.x ?? samplePlayer.position?.mapX) &&
      Number.isFinite(samplePlayer.position?.y ?? samplePlayer.position?.mapY)
        ? {
            x: samplePlayer.position?.x ?? samplePlayer.position?.mapX ?? 0,
            z: samplePlayer.position?.y ?? samplePlayer.position?.mapY ?? 0,
          }
        : null;
    const samplePlayerLngLat = samplePlayerPoint
      ? worldPointToLngLat(samplePlayerPoint)
      : null;

    console.debug("[map] worldToLngLat sample", {
      stop: {
        world: { x: sampleStop.x, z: sampleStop.z },
        lngLat: stopLngLat,
        withinMapBounds: withinBounds(stopLngLat),
      },
      player:
        samplePlayerPoint && samplePlayerLngLat
          ? {
              world: samplePlayerPoint,
              lngLat: samplePlayerLngLat,
              withinMapBounds: withinBounds(samplePlayerLngLat),
            }
          : null,
      transform: {
        linear: null,
        fallbackBounds: gameConfig.worldBounds,
      },
      worldToMapLinearPresent: worldToMapLinear !== null,
      mapBounds: extent,
    });
    didLogWorldToLngLatSampleRef.current = true;
  }, [extent, players, worldPointToLngLat, worldToMapLinear]);

  const updateHoverState = useCallback((next: HoverState | null) => {
    const prev = hoverRef.current;
    if (!next) {
      if (prev) {
        hoverRef.current = null;
        setHoverState(null);
      }
      return;
    }
    const moved =
      !prev ||
      prev.userId !== next.userId ||
      Math.abs(prev.x - next.x) > 4 ||
      Math.abs(prev.y - next.y) > 4;
    if (moved) {
      hoverRef.current = next;
      setHoverState(next);
    }
  }, []);

  const updateStopHoverState = useCallback((next: StopHoverState | null) => {
    const prev = stopHoverRef.current;
    if (!next) {
      if (prev) {
        stopHoverRef.current = null;
        setStopHoverState(null);
      }
      return;
    }
    const moved =
      !prev ||
      prev.name !== next.name ||
      prev.detail !== next.detail ||
      Math.abs(prev.x - next.x) > 4 ||
      Math.abs(prev.y - next.y) > 4;
    if (moved) {
      stopHoverRef.current = next;
      setStopHoverState(next);
    }
  }, []);

  const getPlayerCoords = useCallback((userId: number) => {
    const player = playerByIdRef.current.get(userId);
    const mapX = player?.position?.mapX;
    const mapY = player?.position?.mapY;
    const worldX = player?.position?.x;
    const worldZ = player?.position?.y;
    if (
      typeof mapX === "number" &&
      typeof mapY === "number" &&
      isLikelyNormalizedCoord(mapX) &&
      isLikelyNormalizedCoord(mapY)
    ) {
      return worldPointToLngLat({ x: mapX, z: mapY });
    }
    if (
      typeof worldX === "number" &&
      typeof worldZ === "number" &&
      Number.isFinite(worldX) &&
      Number.isFinite(worldZ)
    ) {
      return worldPointToLngLat({ x: worldX, z: worldZ });
    }
    return null;
  }, [worldPointToLngLat]);

  const getStopCoords = useCallback(
    (stopName: string): [number, number] | null => {
      if (!extent) return null;
      const stop = stopByNameKey.get(normalizeStopNameKey(stopName));
      if (!stop) return null;
      return worldToLngLat(
        { x: stop.x, z: stop.z },
        extent,
        {
          linear: null,
          fallbackBounds: gameConfig.worldBounds,
        }
      );
    },
    [extent, stopByNameKey]
  );

  const centerRequestUserId = centerOnUserRequest?.userId ?? null;
  const centerRequestNonce = centerOnUserRequest?.nonce ?? null;
  const centerRequestStopName = centerOnStopRequest?.stopName ?? null;
  const centerRequestStopNonce = centerOnStopRequest?.nonce ?? null;

  useEffect(() => {
    if (centerRequestUserId === null || centerRequestNonce === null) return;
    const requestKey = `${centerRequestUserId}:${centerRequestNonce}`;
    if (handledCenterRequestRef.current === requestKey) return;
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const coords = getPlayerCoords(centerRequestUserId);
    if (!coords) return;
    map.easeTo({ center: coords, duration: 600 });
    handledCenterRequestRef.current = requestKey;
  }, [
    centerRequestUserId,
    centerRequestNonce,
    getPlayerCoords,
    mapReady,
    mapRef,
    playerById,
  ]);

  useEffect(() => {
    if (!centerRequestStopName || centerRequestStopNonce === null) return;
    const requestKey = `${centerRequestStopName}:${centerRequestStopNonce}`;
    if (handledCenterStopRequestRef.current === requestKey) return;
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const coords = getStopCoords(centerRequestStopName);
    if (!coords) return;
    map.easeTo({ center: coords, duration: 600 });
    handledCenterStopRequestRef.current = requestKey;
  }, [
    centerRequestStopName,
    centerRequestStopNonce,
    getStopCoords,
    mapReady,
    mapRef,
  ]);

  useEffect(() => {
    if (!followSelected || selectedUserId === null) return;
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const coords = getPlayerCoords(selectedUserId);
    if (!coords) return;
    map.easeTo({ center: coords, duration: 450 });
  }, [followSelected, getPlayerCoords, selectedUserId, mapReady, mapRef]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    if (map.getLayer("players-selected-ring")) {
      map.setFilter("players-selected-ring", [
        "==",
        ["get", "userId"],
        selectedUserId ?? -1,
      ]);
    }
  }, [selectedUserId, mapReady, mapRef]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    if (map.getLayer("players-dots")) {
      map.setPaintProperty("players-dots", "circle-radius", dotRadius);
    }
    if (map.getLayer("players-selected-ring")) {
      map.setPaintProperty("players-selected-ring", "circle-radius", dotRadius + 4);
    }
  }, [dotRadius, mapReady, mapRef]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    if (map.getLayer(STOPS_LAYER_ID)) {
      map.setLayoutProperty(STOPS_LAYER_ID, "visibility", showStops ? "visible" : "none");
      if (import.meta.env.DEV) {
        const visibility = map.getLayoutProperty(STOPS_LAYER_ID, "visibility");
        console.debug("[stops] toggle", {
          enabled: showStops,
          visibility,
        });
      }
    }
    runStopsHealthCheck(map, "toggle");
    if (!showStops) {
      updateStopHoverState(null);
      if (!hoverRef.current) {
        map.getCanvas().style.cursor = "";
      }
    }
  }, [
    showStops,
    mapReady,
    mapRef,
    updateStopHoverState,
    runStopsHealthCheck,
  ]);

  useEffect(() => {
    if (!showStops) return;
    const map = mapRef.current;
    if (!map || !mapReady) return;
    ensureStopsSourceAndLayer(map, "enabled");
    writeStopsSourceData(
      map,
      "enabled:refresh",
      `mapInstance:${mapInstanceIdRef.current}`,
      stopsFeatureCollectionRef.current
    );
    runStopsHealthCheck(map, "enabled");
  }, [
    mapReady,
    mapRef,
    runStopsHealthCheck,
    showStops,
    ensureStopsSourceAndLayer,
    writeStopsSourceData,
  ]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    ensureStopsSourceAndLayer(map, "theme");
    if (map.getLayer("bg")) {
      map.setPaintProperty("bg", "background-color", backgroundColor);
    }
    if (map.getLayer(ROUTE_RUN_LAYER_ID)) {
      map.setPaintProperty(
        ROUTE_RUN_LAYER_ID,
        "line-color",
        ROUTE_RUN_SPEED_COLOR_EXPRESSION
      );
    }
    if (map.getLayer("players-selected-ring")) {
      map.setPaintProperty("players-selected-ring", "circle-stroke-color", highlightColor);
    }
    if (map.getLayer(STOPS_LAYER_ID)) {
      map.setPaintProperty(STOPS_LAYER_ID, "circle-color", [
        "case",
        ["boolean", ["get", "isSelectedStop"], false],
        stopSelectColor,
        ["==", ["get", "routeStopColor"], "green"],
        routeStopPassedColor,
        ["==", ["get", "routeStopColor"], "orange"],
        routeStopNextColor,
        ["==", ["get", "routeStopColor"], "grey"],
        routeStopFutureColor,
        stopFillColor,
      ]);
      map.setPaintProperty(STOPS_LAYER_ID, "circle-stroke-color", [
        "case",
        ["boolean", ["get", "isSelectedStop"], false],
        stopSelectStrokeColor,
        ["boolean", ["get", "isRouteStop"], false],
        routeStopStrokeColor,
        stopStrokeColor,
      ]);
    }
  }, [
    backgroundColor,
    highlightColor,
    mapReady,
    mapRef,
    routeStopFutureColor,
    routeStopNextColor,
    routeStopPassedColor,
    routeStopStrokeColor,
    stopFillColor,
    stopSelectColor,
    stopSelectStrokeColor,
    stopStrokeColor,
    ensureStopsSourceAndLayer,
  ]);

  useEffect(() => {
    const map = mapRef.current;
    const container = mapContainerRef.current;
    if (!map || !container || !mapReady) return undefined;
    // On mobile, keep native scroll/touch zoom. Custom wheel handler is desktop-only.
    if (isMobileDevice()) return undefined;
    map.scrollZoom.disable();
    let wheelAccum = 0;
    let rafId: number | null = null;
    let lastWheelLngLat: maplibregl.LngLat | null = null;

    const applyWheel = () => {
      rafId = null;
      const activeMap = mapRef.current;
      if (!activeMap) return;
      const current = activeMap.getZoom();
      const delta = wheelAccum;
      wheelAccum = 0;
      const minZoom = activeMap.getMinZoom();
      const maxZoom = activeMap.getMaxZoom();
      const next = Math.max(minZoom, Math.min(maxZoom, current + delta));
      if (next === current) return;
      if (
        zoomToCursor &&
        lastWheelLngLat &&
        Number.isFinite(lastWheelLngLat.lng) &&
        Number.isFinite(lastWheelLngLat.lat)
      ) {
        activeMap.zoomTo(next, { around: lastWheelLngLat, duration: 80 });
      } else {
        activeMap.zoomTo(next, { duration: 80 });
      }
    };

    const handleWheel = (event: WheelEvent) => {
      event.preventDefault();
      if (!hasUserInteractedRef.current) {
        hasUserInteractedRef.current = true;
      }
      const activeMap = mapRef.current;
      if (!activeMap) return;
      const rect = container.getBoundingClientRect();
      const point = new maplibregl.Point(event.clientX - rect.left, event.clientY - rect.top);
      lastWheelLngLat = activeMap.unproject(point);
      const d = Math.max(-60, Math.min(60, event.deltaY));
      const zoomDelta = -d * 0.0035;
      wheelAccum += zoomDelta;
      if (rafId === null) {
        rafId = requestAnimationFrame(applyWheel);
      }
    };

    container.addEventListener("wheel", handleWheel, { passive: false });
    return () => {
      container.removeEventListener("wheel", handleWheel);
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
      }
    };
  }, [zoomToCursor, mapReady, mapRef, extent]);

  useEffect(() => {
    const container = mapContainerRef.current;
    if (!container || mapRef.current || !extent || !containerReady) return;

    const mobile = isMobileDevice();
    const effectiveMaxZoom = mobile ? MOBILE_MAX_ZOOM : MAX_ZOOM;

    const map = new maplibregl.Map({
      container,
      style: buildBaseStyle(backgroundColor),
      center: [
        (extent.minLng + extent.maxLng) / 2,
        (extent.minLat + extent.maxLat) / 2,
      ],
      zoom: 0,
      minZoom: MIN_ZOOM,
      maxZoom: effectiveMaxZoom,
      renderWorldCopies: false,
      dragRotate: false,
      pitchWithRotate: false,
      dragPan: true,
      scrollZoom: true,
      doubleClickZoom: true,
      touchZoomRotate: true,
      attributionControl: false,
      canvasContextAttributes: {
        failIfMajorPerformanceCaveat: false,
      },
    });
    mapRef.current = map;

    // WebGL context recovery handlers
    const canvas = map.getCanvas();
    const handleContextLost = (e: Event) => {
      e.preventDefault();
      console.warn("[map] WebGL context lost — preventing default to allow recovery");
    };
    const handleContextRestored = () => {
      console.info("[map] WebGL context restored — triggering style reload");
      const currentStyle = map.getStyle();
      if (currentStyle) {
        map.setStyle(currentStyle);
      }
    };
    canvas.addEventListener("webglcontextlost", handleContextLost);
    canvas.addEventListener("webglcontextrestored", handleContextRestored);

    mapInstanceIdRef.current += 1;
    routeGuidanceLoadTokenRef.current = 0;
    routeGuidanceActiveKeyRef.current = null;
    routeGuidanceProgressByUserRef.current.clear();
    routeGuidanceProcessedTrailCountRef.current.clear();
    routeGuidanceFeatureCollectionRef.current = createEmptyRouteGuidanceFeatureCollection();
    stopsFeatureCollectionRef.current = {
      type: "FeatureCollection",
      features: [],
    };
    baseStopsFeatureCollectionRef.current = {
      type: "FeatureCollection",
      features: [],
    };
    setStopsBaseVersion(0);
    stopsBuiltExtentKeyRef.current = null;
    stopsBuildCountRef.current = 0;
    stopsBuildDepsRef.current = null;
    didLogWorldToLngLatSampleRef.current = false;
    lastPlayerPathLogKeyRef.current = null;
    lastStopsLayerOrderLogKeyRef.current = null;

    map.touchZoomRotate.disableRotation();
    map.dragRotate.disable();

    const resizeTarget = mapContainerRef.current?.parentElement ?? mapContainerRef.current;
    const resizeObserver = new ResizeObserver(() => {
      const activeMap = mapRef.current;
      if (!activeMap || !resizeTarget) return;
      activeMap.resize();
      const w = resizeTarget.clientWidth;
      const h = resizeTarget.clientHeight;
      containerSizeRef.current = { w, h };
      if (w > 50 && h > 50 && boundsRef?.current) {
        // Fullscreen looked correct because it triggered a resize after layout settled.
        // We only auto-fit once the container has a real, stable size.
        scheduleAutoFit(activeMap, boundsRef.current, "resize", extentAspectRef.current);
      }
    });
    if (resizeTarget) {
      resizeObserver.observe(resizeTarget);
    }
    map.resize();
    requestAnimationFrame(() => {
      map.resize();
    });
    const handleFullscreen = () => {
      map.resize();
      if (boundsRef?.current) {
        scheduleAutoFit(map, boundsRef.current, "fullscreen", extentAspectRef.current);
      }
    };
    document.addEventListener("fullscreenchange", handleFullscreen);

    const handleMove = (event: MapLayerMouseEvent) => {
      const feature = event.features?.[0];
      if (!feature) return;
      const rawId = feature.properties?.userId;
      const userId = typeof rawId === "number" ? rawId : Number(rawId);
      if (!Number.isFinite(userId)) return;
      updateHoverState({ userId, x: event.point.x, y: event.point.y });
      map.getCanvas().style.cursor = "pointer";
    };

    const handleLeave = () => {
      updateHoverState(null);
      if (!stopHoverRef.current) {
        map.getCanvas().style.cursor = "";
      }
    };

    const getStopHover = (event: MapLayerMouseEvent): StopHoverState | null => {
      const feature = event.features?.[0];
      if (!feature) return null;
      const nameRaw = feature.properties?.stopName ?? feature.properties?.name;
      const hoverDetailRaw = feature.properties?.hoverDetail;
      const routeCodeRaw = feature.properties?.routeCode;
      const routesTextRaw = feature.properties?.routesText;
      const routesRaw = feature.properties?.routes;
      const name =
        typeof nameRaw === "string" && nameRaw.trim().length > 0
          ? nameRaw
          : typeof nameRaw === "number" && Number.isFinite(nameRaw)
            ? String(nameRaw)
            : "Unknown stop";
      const routesFromArray =
        Array.isArray(routesRaw) &&
        routesRaw.every((value) => typeof value === "string")
          ? routesRaw.join(", ")
          : "";
      const routesText =
        typeof routesTextRaw === "string" && routesTextRaw.trim().length > 0
          ? routesTextRaw
          : routesFromArray.trim().length > 0
            ? routesFromArray
            : "Unknown";
      const routeCode =
        typeof routeCodeRaw === "string" && routeCodeRaw.trim().length > 0
          ? routeCodeRaw.trim()
          : null;
      const detail =
        typeof hoverDetailRaw === "string" && hoverDetailRaw.trim().length > 0
          ? hoverDetailRaw
          : routeCode
            ? `Route ${routeCode}`
            : `Routes: ${routesText}`;
      return { name, detail, x: event.point.x, y: event.point.y };
    };

    const handleStopEnter = (event: MapLayerMouseEvent) => {
      const hover = getStopHover(event);
      if (!hover) return;
      updateStopHoverState(hover);
      map.getCanvas().style.cursor = "pointer";
    };

    const handleStopMove = (event: MapLayerMouseEvent) => {
      const hover = getStopHover(event);
      if (!hover) return;
      updateStopHoverState(hover);
      map.getCanvas().style.cursor = "pointer";
    };

    const handleStopLeave = () => {
      updateStopHoverState(null);
      if (!hoverRef.current) {
        map.getCanvas().style.cursor = "";
      }
    };

    const handleDotClick = (event: MapLayerMouseEvent) => {
      const feature = event.features?.[0];
      if (!feature) return;
      const rawId = feature.properties?.userId;
      const userId = typeof rawId === "number" ? rawId : Number(rawId);
      if (!Number.isFinite(userId)) return;
      const current = selectedUserIdRef.current;
      onSelectUserIdRef.current(current === userId ? null : userId);
    };

    const handleStopClick = (event: MapLayerMouseEvent) => {
      const feature = event.features?.[0];
      if (!feature) return;
      const rawStopName = feature.properties?.stopName ?? feature.properties?.name;
      const stopName =
        typeof rawStopName === "string"
          ? rawStopName.trim()
          : typeof rawStopName === "number" && Number.isFinite(rawStopName)
            ? String(rawStopName)
            : "";
      if (!stopName) return;
      onSelectStopNameRef.current?.(stopName);
    };

    const handleMapClick = (event: MapMouseEvent) => {
      const hitPlayers = map.queryRenderedFeatures(event.point, { layers: ["players-dots"] });
      const hitStops = map.queryRenderedFeatures(event.point, { layers: [STOPS_LAYER_ID] });
      if (hitPlayers.length === 0 && hitStops.length === 0) {
        onSelectStopNameRef.current?.(null);
        onSelectUserIdRef.current(null);
      }
    };

    let clampToBounds: (() => void) | null = null;
    const isClampingRef = { current: false };
    const registerInteraction = () => {
      if (hasUserInteractedRef.current) return;
      hasUserInteractedRef.current = true;
      if (autoFitTimerRef.current !== null) {
        window.clearTimeout(autoFitTimerRef.current);
        autoFitTimerRef.current = null;
      }
    };
    const handleTouchStart = () => registerInteraction();
    const handleStyleData = () => {
      if (!map.isStyleLoaded()) return;
      ensureRouteGuidanceSourceAndLayer(map, "styledata");
      writeRouteGuidanceGeojson(
        map,
        "styledata:guidance",
        routeGuidanceFeatureCollectionRef.current
      );
      ensureStopsSourceAndLayer(map, "styledata");
      writeStopsSourceData(
        map,
        "styledata:refresh",
        `mapInstance:${mapInstanceIdRef.current}`,
        stopsFeatureCollectionRef.current
      );
      runStopsHealthCheck(map, "styledata");
    };
    const initMapContent = () => {
      const bounds: maplibregl.LngLatBoundsLike = [
        [extent.minLng, extent.minLat],
        [extent.maxLng, extent.maxLat],
      ];
      const midLng = (extent.minLng + extent.maxLng) / 2;
      const yMin = mercatorYFromLat(extent.minLat);
      const yMax = mercatorYFromLat(extent.maxLat);
      const midLat = latFromMercatorY((yMin + yMax) / 2);
      const q0: Extent = { minLng: extent.minLng, maxLng: midLng, minLat: midLat, maxLat: extent.maxLat };
      const q1: Extent = { minLng: midLng, maxLng: extent.maxLng, minLat: midLat, maxLat: extent.maxLat };
      const q2: Extent = { minLng: extent.minLng, maxLng: midLng, minLat: extent.minLat, maxLat: midLat };
      const q3: Extent = { minLng: midLng, maxLng: extent.maxLng, minLat: extent.minLat, maxLat: midLat };

      map.addSource("base-low", {
        type: "image",
        url: mapImageUrls.low,
        coordinates: getImageCoords(extent),
      });
      map.addLayer({
        id: "base-low-layer",
        type: "raster",
        source: "base-low",
        maxzoom: 2.5,
        paint: { "raster-resampling": "linear", "raster-fade-duration": 0 },
      });

      map.addSource("base-mid", {
        type: "image",
        url: mapImageUrls.mid,
        coordinates: getImageCoords(extent),
      });
      map.addLayer({
        id: "base-mid-layer",
        type: "raster",
        source: "base-mid",
        minzoom: 2.5,
        // On mobile: mid-res covers all remaining zoom levels (no hi-res loaded)
        // On desktop: mid-res stops at zoom 5 where hi-res quadrants take over
        maxzoom: mobile ? effectiveMaxZoom + 1 : 5,
        paint: { "raster-resampling": "linear", "raster-fade-duration": 0 },
      });

      // Hi-res 8192px quadrant tiles: skip entirely on mobile
      // (each is ~165MB GPU texture RAM, 4× = ~660MB — exceeds mobile GPU limits)
      if (!mobile) {
        const hiSources = [
          { id: "q0", extent: q0 },
          { id: "q1", extent: q1 },
          { id: "q2", extent: q2 },
          { id: "q3", extent: q3 },
        ];
        hiSources.forEach((source) => {
          map.addSource(`base-hi-${source.id}`, {
            type: "image",
            url: mapImageUrls.high(source.id),
            coordinates: getImageCoords(source.extent),
          });
          map.addLayer({
            id: `base-hi-${source.id}-layer`,
            type: "raster",
            source: `base-hi-${source.id}`,
            minzoom: 5,
            paint: { "raster-resampling": "linear", "raster-fade-duration": 0 },
          });
        });
      }

      if (!map.getSource(ROUTE_RUN_SOURCE_ID)) {
        map.addSource(ROUTE_RUN_SOURCE_ID, {
          type: "geojson",
          lineMetrics: true,
          data: routeRunFeatureCollectionRef.current,
        });
      }
      if (!map.getLayer(ROUTE_RUN_LAYER_ID)) {
        map.addLayer({
          id: ROUTE_RUN_LAYER_ID,
          type: "line",
          source: ROUTE_RUN_SOURCE_ID,
          layout: {
            "line-join": "round",
            "line-cap": "round",
          },
          paint: {
            "line-width": [
              "interpolate",
              ["linear"],
              ["zoom"],
              10,
              2,
              14,
              4,
              17,
              7,
            ],
            "line-blur": 0.6,
            "line-opacity": 0.85,
            "line-color": ROUTE_RUN_SPEED_COLOR_EXPRESSION,
          },
        });
      }

      ensureRouteGuidanceSourceAndLayer(map, "style-ready");
      writeRouteGuidanceGeojson(
        map,
        "style-ready:guidance",
        routeGuidanceFeatureCollectionRef.current
      );

      map.addSource("players", {
        type: "geojson",
        data: featureCollectionRef.current,
      });
      map.addLayer({
        id: "players-dots",
        type: "circle",
        source: "players",
        paint: {
          "circle-radius": dotRadius,
          "circle-color": ["get", "color"],
          "circle-stroke-color": borderColor,
          "circle-stroke-width": 2,
          "circle-opacity": 1,
        },
      });
      map.addLayer({
        id: "players-selected-ring",
        type: "circle",
        source: "players",
        filter: ["==", ["get", "userId"], selectedUserIdRef.current ?? -1],
        paint: {
          "circle-radius": dotRadius + 4,
          "circle-color": "transparent",
          "circle-stroke-color": highlightColor,
          "circle-stroke-width": 3,
        },
      });

      ensureStopsSourceAndLayer(map, "style-ready");
      writeStopsSourceData(
        map,
        "style-ready:init",
        `mapInstance:${mapInstanceIdRef.current}`,
        stopsFeatureCollectionRef.current
      );

      if (boundsRef) {
        boundsRef.current = bounds;
      }
      map.resize();
      requestAnimationFrame(() => {
        map.resize();
      });
      const resizeTargetEl = mapContainerRef.current?.parentElement ?? mapContainerRef.current;
      if (resizeTargetEl) {
        const w = resizeTargetEl.clientWidth;
        const h = resizeTargetEl.clientHeight;
        containerSizeRef.current = { w, h };
        if (w > 50 && h > 50) {
          scheduleAutoFit(map, bounds, "load", extentAspectRef.current);
        }
      }
      startEnsureInitialFit();
      map.scrollZoom.enable();
      map.doubleClickZoom.enable();
      map.dragPan.enable();
      map.boxZoom.enable();
      map.keyboard.enable();
      map.touchZoomRotate.enable();
      map.touchZoomRotate.disableRotation();
      map.dragRotate.disable();
      clampToBounds = () => {
        if (isClampingRef.current) return;
        const center = map.getCenter();
        const minLng = extent.minLng;
        const maxLng = extent.maxLng;
        const minLat = extent.minLat;
        const maxLat = extent.maxLat;
        const bleedLng = (maxLng - minLng) * 0.15;
        const bleedLat = (maxLat - minLat) * 0.15;
        const minBleedLng = minLng - bleedLng;
        const maxBleedLng = maxLng + bleedLng;
        const minBleedLat = minLat - bleedLat;
        const maxBleedLat = maxLat + bleedLat;
        const clampedLng = Math.max(minBleedLng, Math.min(maxBleedLng, center.lng));
        const clampedLat = Math.max(minBleedLat, Math.min(maxBleedLat, center.lat));
        const dx = Math.abs(clampedLng - center.lng);
        const dy = Math.abs(clampedLat - center.lat);
        if (dx < 1e-6 && dy < 1e-6) return;
        isClampingRef.current = true;
        map.jumpTo({ center: [clampedLng, clampedLat] });
        isClampingRef.current = false;
      };
      map.on("moveend", clampToBounds);
      if (defaultViewRef) {
        const center = map.getCenter();
        defaultViewRef.current = { center: [center.lng, center.lat], zoom: map.getZoom() };
      }

      map.on("dragstart", registerInteraction);
      map.on("zoomstart", registerInteraction);
      map.on("rotatestart", registerInteraction);
      map.on("pitchstart", registerInteraction);
      map.getCanvas().addEventListener("touchstart", handleTouchStart, { passive: true });

      map.off("mousemove", "players-dots", handleMove);
      map.off("mouseleave", "players-dots", handleLeave);
      map.off("click", "players-dots", handleDotClick);
      map.off("mouseenter", STOPS_LAYER_ID, handleStopEnter);
      map.off("mousemove", STOPS_LAYER_ID, handleStopMove);
      map.off("mouseleave", STOPS_LAYER_ID, handleStopLeave);
      map.off("click", STOPS_LAYER_ID, handleStopClick);
      map.off("click", handleMapClick);
      map.on("mousemove", "players-dots", handleMove);
      map.on("mouseleave", "players-dots", handleLeave);
      map.on("click", "players-dots", handleDotClick);
      map.on("mouseenter", STOPS_LAYER_ID, handleStopEnter);
      map.on("mousemove", STOPS_LAYER_ID, handleStopMove);
      map.on("mouseleave", STOPS_LAYER_ID, handleStopLeave);
      map.on("click", STOPS_LAYER_ID, handleStopClick);
      map.on("click", handleMapClick);

      setMapReady(true);
      runStopsHealthCheck(map, "style-ready:complete");
    };

    if (map.isStyleLoaded()) {
      initMapContent();
    } else {
      map.once("load", initMapContent);
    }
    map.on("styledata", handleStyleData);

    return () => {
      resizeObserver.disconnect();
      document.removeEventListener("fullscreenchange", handleFullscreen);
      if (initialFitRafRef.current !== null) {
        cancelAnimationFrame(initialFitRafRef.current);
        initialFitRafRef.current = null;
      }
      if (ensureFitRafRef.current !== null) {
        cancelAnimationFrame(ensureFitRafRef.current);
        ensureFitRafRef.current = null;
      }
      if (ensureFitRaf2Ref.current !== null) {
        cancelAnimationFrame(ensureFitRaf2Ref.current);
        ensureFitRaf2Ref.current = null;
      }
      if (ensureFitTimerRef.current !== null) {
        window.clearTimeout(ensureFitTimerRef.current);
        ensureFitTimerRef.current = null;
      }
      if (autoFitTimerRef.current !== null) {
        window.clearTimeout(autoFitTimerRef.current);
        autoFitTimerRef.current = null;
      }
      canvas.removeEventListener("webglcontextlost", handleContextLost);
      canvas.removeEventListener("webglcontextrestored", handleContextRestored);
      map.getCanvas().removeEventListener("touchstart", handleTouchStart);
      if (clampToBounds) {
        map.off("moveend", clampToBounds);
      }
      map.off("mousemove", "players-dots", handleMove);
      map.off("mouseleave", "players-dots", handleLeave);
      map.off("click", "players-dots", handleDotClick);
      map.off("mouseenter", STOPS_LAYER_ID, handleStopEnter);
      map.off("mousemove", STOPS_LAYER_ID, handleStopMove);
      map.off("mouseleave", STOPS_LAYER_ID, handleStopLeave);
      map.off("click", STOPS_LAYER_ID, handleStopClick);
      map.off("click", handleMapClick);
      map.off("dragstart", registerInteraction);
      map.off("zoomstart", registerInteraction);
      map.off("rotatestart", registerInteraction);
      map.off("pitchstart", registerInteraction);
      map.off("load", initMapContent);
      map.off("styledata", handleStyleData);
      map.remove();
      mapRef.current = null;
      setMapReady(false);
    };
  }, [
    backgroundColor,
    borderColor,
    highlightColor,
    mapRef,
    updateHoverState,
    updateStopHoverState,
    ensureRouteGuidanceSourceAndLayer,
    writeRouteGuidanceGeojson,
    ensureStopsSourceAndLayer,
    writeStopsSourceData,
    runStopsHealthCheck,
    defaultViewRef,
    boundsRef,
    extent,
    scheduleAutoFit,
    containerReady,
    startEnsureInitialFit,
    routeStopFutureColor,
    routeStopNextColor,
    routeStopPassedColor,
    routeStopStrokeColor,
    stopFillColor,
    stopSelectColor,
    stopSelectStrokeColor,
    stopStrokeColor,
  ]);

  const hoverPlayer = hoverState ? playerById.get(hoverState.userId) : null;
  const milesValue = typeof hoverPlayer?.miles === "number" ? hoverPlayer.miles : 0;
  const speedSource =
    typeof hoverPlayer?.speed === "number"
      ? hoverPlayer.speed
      : typeof hoverPlayer?.speedMph === "number"
        ? hoverPlayer.speedMph
        : null;
  const speedDisplay = speedSource === null ? null : `${Math.round(speedSource)} mph`;
  const busDisplay =
    typeof hoverPlayer?.bus === "string" && hoverPlayer.bus.trim().length > 0
      ? hoverPlayer.bus.trim()
      : null;

  const wrapperClassName = className ? `live-map-root ${className}` : "live-map-root";

  return (
    <div className={wrapperClassName}>
      <div className="maplibre-container" ref={mapContainerRef} />
      <div className="map-tooltip-layer">
        {import.meta.env.DEV && extentError ? (
          <div
            className="map-tooltip"
            style={{
              left: 16,
              top: 16,
              maxWidth: 320,
              borderColor: "#f87171",
            }}
          >
            <div className="tooltip-row">
              <span className="username-link">Map raster failed to load</span>
            </div>
            <div className="tooltip-row">
              <span className="muted small">{extentError}</span>
            </div>
          </div>
        ) : null}
        {hoverState && hoverPlayer ? (
          <div
            className="map-tooltip"
            style={{
              left: hoverState.x,
              top: hoverState.y,
              transform: "translate(10px, -10px)",
            }}
          >
            <div className="tooltip-row">
              <span className="username-link">{hoverPlayer.name}</span>
              <span className="muted small">{hoverPlayer.displayName}</span>
            </div>
            <div className="tooltip-row">
              <span className="pill">{hoverPlayer.role || hoverPlayer.team || "-"}</span>
              <span className="pill">{hoverPlayer.rank ?? "-"}</span>
            </div>
            <div className="tooltip-row">
              {hoverPlayer.vehicle != null && (
                <span className="pill">Vehicle {hoverPlayer.vehicle}</span>
              )}
              {busDisplay ? <span className="pill">Bus {busDisplay}</span> : null}
              {speedDisplay ? <span className="pill">Speed {speedDisplay}</span> : null}
              <span className="pill">Miles {milesValue.toFixed(2)}</span>
              <span className="pill">Cash {hoverPlayer.cash ?? 0}</span>
            </div>
            <div className="tooltip-row">
              {hoverPlayer.routeCode && (
                <span className="pill">Route {hoverPlayer.routeCode}</span>
              )}
              {typeof hoverPlayer.freedriveEnabled === "boolean" && (
                <span className="pill">
                  {hoverPlayer.freedriveEnabled ? "Freedrive" : "Service"}
                </span>
              )}
            </div>
          </div>
        ) : null}
        {!hoverState && stopHoverState ? (
          <div
            className="map-tooltip"
            style={{
              left: stopHoverState.x,
              top: stopHoverState.y,
              transform: "translate(10px, -10px)",
            }}
          >
            {stopHoverState.detail.startsWith("Route ") ? (
              <div className="tooltip-row">
                <span className="username-link">{`${stopHoverState.name} • ${stopHoverState.detail}`}</span>
              </div>
            ) : (
              <>
                <div className="tooltip-row">
                  <span className="username-link">{stopHoverState.name}</span>
                </div>
                <div className="tooltip-row">
                  <span className="pill">{stopHoverState.detail}</span>
                </div>
              </>
            )}
          </div>
        ) : null}
      </div>
    </div>
  );
};

export default LiveMapMaplibre;
