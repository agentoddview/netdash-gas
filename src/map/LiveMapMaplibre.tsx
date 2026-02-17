import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import maplibregl, {
  type GeoJSONSource,
  type Map as MapLibreMap,
  type MapLayerMouseEvent,
  type MapMouseEvent,
  type StyleSpecification,
} from "maplibre-gl";
import { useTheme } from "../ThemeContext";
import {
  resolveStableWorldToMapLinear,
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
  type StopFeatureProperties,
  stopsWorld,
} from "./stops";
import { WORLD_BOUNDS } from "./worldBounds";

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
  freedriveEnabled?: boolean | null;
};

export type DotSize = "small" | "medium" | "large";

export type LiveMapMaplibreProps = {
  players: LiveMapPlayer[];
  serverId?: string | null;
  selectedUserId: number | null;
  onSelectUserId: (userId: number | null) => void;
  followSelected?: boolean;
  centerOnUserRequest?: { userId: number; nonce: number } | null;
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
  routesText: string;
  x: number;
  y: number;
};

type PlayerFeatureProperties = {
  userId: number;
  color: string;
};

type PlayerTrackFeatureProperties = {
  speedMph: number | null;
  ts: number;
};

type PlayerTrackFeatureCollection = GeoJSON.FeatureCollection<
  GeoJSON.LineString,
  PlayerTrackFeatureProperties
>;

type VehicleCacheEntry = {
  vehicle: string;
  ts: number;
};

type TrailPoint = {
  plotX: number;
  plotY: number;
  worldX?: number;
  worldZ?: number;
  coordMode: "normalized" | "world";
  speedMph: number | null;
  ts: number;
};

type PlayerTrailState = {
  segments: TrailPoint[][];
  lastPoint: TrailPoint | null;
  active: boolean;
  lastValidVehicle?: VehicleCacheEntry;
};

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
const MAP_IMAGE_URL = withMapVersion(withBase("map/generated/base_low.png"));
const MAP_IMAGE_MID_URL = withMapVersion(withBase("map/generated/base_mid.png"));
const MAP_IMAGE_HI_URL = (id: string) => withMapVersion(withBase(`map/generated/base_hi_${id}.png`));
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
const MAX_TRACK_SEGMENTS = 3000;
const ZERO_SEGMENT_THRESHOLD = 1e-6;
const NORMALIZED_MIN = -0.1;
const NORMALIZED_MAX = 1.1;
const EXTENT_KEY_PRECISION = 8;
const STOPS_RANGE_EPSILON = 1e-9;
const COORD_ASSERT_MIN = -0.25;
const COORD_ASSERT_MAX = 1.25;
const VEHICLE_CACHE_WINDOW_MS = 30_000;
const TRAIL_TELEPORT_WORLD_THRESHOLD = 2000;
const TRAIL_TELEPORT_NORMALIZED_THRESHOLD = 0.08;
const TRAIL_LOG_RATE_LIMIT_MS = 12_000;
const MAX_TRAIL_POINTS_PER_USER = 360;
const MAX_TRAIL_AGE_MS = 20 * 60 * 1000;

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

const normalizeVehicleValue = (value: unknown): string | null => {
  if (value === null || value === undefined) return null;
  const text = String(value).trim();
  if (!text) return null;
  const lowered = text.toLowerCase();
  if (lowered === "n/a" || lowered === "na" || lowered === "none") return null;
  return text;
};

const isPassenger = (player: LiveMapPlayer): boolean => {
  const role = typeof player.role === "string" ? player.role.trim() : "";
  const team = typeof player.team === "string" ? player.team.trim() : "";
  return role === "Passenger" || team === "Passenger";
};

const getEffectiveVehicle = (
  player: LiveMapPlayer,
  state: PlayerTrailState,
  now: number
): string | null => {
  const current = normalizeVehicleValue(player.vehicle ?? player.bus);
  if (current) {
    state.lastValidVehicle = { vehicle: current, ts: now };
    return current;
  }
  const cached = state.lastValidVehicle;
  if (cached && now - cached.ts <= VEHICLE_CACHE_WINDOW_MS) {
    return cached.vehicle;
  }
  return null;
};

const shouldRenderTrail = (
  player: LiveMapPlayer,
  state: PlayerTrailState,
  now: number
): boolean => {
  if (isPassenger(player)) return false;
  return getEffectiveVehicle(player, state, now) !== null;
};

const hasWorldCoords = (point: TrailPoint) =>
  typeof point.worldX === "number" &&
  Number.isFinite(point.worldX) &&
  typeof point.worldZ === "number" &&
  Number.isFinite(point.worldZ);

const isTeleport = (prev: TrailPoint, next: TrailPoint): boolean => {
  if (hasWorldCoords(prev) && hasWorldCoords(next)) {
    const dx = (next.worldX ?? 0) - (prev.worldX ?? 0);
    const dz = (next.worldZ ?? 0) - (prev.worldZ ?? 0);
    return Math.hypot(dx, dz) > TRAIL_TELEPORT_WORLD_THRESHOLD;
  }

  if (prev.coordMode !== next.coordMode) return true;
  const dx = next.plotX - prev.plotX;
  const dy = next.plotY - prev.plotY;
  const threshold =
    prev.coordMode === "normalized" && next.coordMode === "normalized"
      ? TRAIL_TELEPORT_NORMALIZED_THRESHOLD
      : TRAIL_TELEPORT_WORLD_THRESHOLD;
  return Math.hypot(dx, dy) > threshold;
};

const pruneTrailState = (state: PlayerTrailState, now: number) => {
  if (state.segments.length === 0) return;
  for (const segment of state.segments) {
    while (segment.length > 0 && now - segment[0].ts > MAX_TRAIL_AGE_MS) {
      segment.shift();
    }
  }
  state.segments = state.segments.filter((segment) => segment.length > 0);

  let totalPoints = state.segments.reduce((acc, segment) => acc + segment.length, 0);
  while (totalPoints > MAX_TRAIL_POINTS_PER_USER && state.segments.length > 0) {
    const first = state.segments[0];
    if (first.length <= 1) {
      totalPoints -= first.length;
      state.segments.shift();
      continue;
    }
    first.shift();
    totalPoints -= 1;
  }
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

const loadMapExtent = async (): Promise<ExtentInfo> => {
  const img = new Image();
  img.src = MAP_IMAGE_URL;
  await img.decode();
  const { bounds, aspect } = computeAspectCorrectImageCoords({
    centerLng: 0,
    centerLat: 0,
    halfWidthLng: HALF_WIDTH_LNG,
    imageWidth: img.naturalWidth,
    imageHeight: img.naturalHeight,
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
  onSelectUserId,
  followSelected = false,
  centerOnUserRequest = null,
  className,
  dotRadius = 6,
  zoomToCursor = true,
  showStops = true,
  mapRef: externalMapRef,
  defaultViewRef,
  boundsRef,
}) => {
  const { theme } = useTheme();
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
  const showStopsRef = useRef(showStops);
  const hoverRef = useRef<HoverState | null>(null);
  const stopHoverRef = useRef<StopHoverState | null>(null);
  const handledCenterRequestRef = useRef<string | null>(null);
  const [hoverState, setHoverState] = useState<HoverState | null>(null);
  const [stopHoverState, setStopHoverState] = useState<StopHoverState | null>(null);
  const playerByIdRef = useRef<Map<number, LiveMapPlayer>>(new Map());
  const featureCollectionRef = useRef<
    GeoJSON.FeatureCollection<GeoJSON.Point, PlayerFeatureProperties>
  >({
    type: "FeatureCollection",
    features: [],
  } as GeoJSON.FeatureCollection<GeoJSON.Point, PlayerFeatureProperties>);
  const trackFeatureCollectionRef = useRef<PlayerTrackFeatureCollection>({
    type: "FeatureCollection",
    features: [],
  });
  const stopsFeatureCollectionRef = useRef<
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
  const extentAspectRef = useRef(1);
  const playerTrailsRef = useRef<Map<number, PlayerTrailState>>(new Map());
  const trailLogLimiterRef = useRef<Map<string, number>>(new Map());
  const [trailVersion, setTrailVersion] = useState(0);

  const backgroundColor = theme === "light" ? "#e6ebf5" : "#0b1220";
  const highlightColor = theme === "light" ? "#2563eb" : "#60a5fa";
  const borderColor = theme === "light" ? "#0b0f1e" : "#0b0f1e";
  const stopFillColor = theme === "light" ? "#f97316" : "#fb923c";
  const stopStrokeColor = theme === "light" ? "#ffffff" : "#0b0f1e";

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
      map.setMaxZoom(Math.max(Math.min(MAX_ZOOM, fitZoom + 12), 22));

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
    loadMapExtent()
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
  }, []);

  useEffect(() => {
    selectedUserIdRef.current = selectedUserId;
  }, [selectedUserId]);

  useEffect(() => {
    onSelectUserIdRef.current = onSelectUserId;
  }, [onSelectUserId]);

  useEffect(() => {
    showStopsRef.current = showStops;
  }, [showStops]);

  useEffect(() => {
    playerTrailsRef.current.clear();
    setTrailVersion((prev) => prev + 1);
  }, [serverId]);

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
      });
    },
    [extent, worldToMapLinear]
  );

  const buildTrailPoint = useCallback((player: LiveMapPlayer, now: number): TrailPoint | null => {
    const mapX = player.position?.mapX;
    const mapY = player.position?.mapY;
    const worldX = player.position?.x;
    const worldZ = player.position?.y;
    const hasWorld =
      typeof worldX === "number" &&
      Number.isFinite(worldX) &&
      typeof worldZ === "number" &&
      Number.isFinite(worldZ);
    const speed =
      typeof player.speed === "number"
        ? player.speed
        : typeof player.speedMph === "number"
          ? player.speedMph
          : null;

    if (
      typeof mapX === "number" &&
      typeof mapY === "number" &&
      isLikelyNormalizedCoord(mapX) &&
      isLikelyNormalizedCoord(mapY)
    ) {
      return {
        plotX: mapX,
        plotY: mapY,
        worldX: hasWorld ? worldX : undefined,
        worldZ: hasWorld ? worldZ : undefined,
        coordMode: "normalized",
        speedMph: speed,
        ts: now,
      };
    }
    if (hasWorld) {
      return {
        plotX: worldX,
        plotY: worldZ ?? 0,
        worldX,
        worldZ,
        coordMode: "world",
        speedMph: speed,
        ts: now,
      };
    }
    return null;
  }, []);

  const logTrailSuppressed = useCallback(
    (player: LiveMapPlayer, reason: "passenger" | "vehicle", now: number) => {
      if (!import.meta.env.DEV) return;
      const selectedId = selectedUserIdRef.current;
      if (selectedId === null || selectedId !== player.userId) return;
      const key = `${player.userId}:${reason}`;
      const last = trailLogLimiterRef.current.get(key) ?? 0;
      if (now - last < TRAIL_LOG_RATE_LIMIT_MS) return;
      trailLogLimiterRef.current.set(key, now);
      console.debug("[trail] suppressed", {
        userId: player.userId,
        reason,
        role: player.role ?? null,
        team: player.team ?? null,
        vehicle: player.vehicle ?? null,
        bus: player.bus ?? null,
      });
    },
    []
  );

  const logTeleportBreak = useCallback(
    (playerId: number, distance: number, coordMode: TrailPoint["coordMode"], now: number) => {
      if (!import.meta.env.DEV) return;
      const selectedId = selectedUserIdRef.current;
      if (selectedId === null || selectedId !== playerId) return;
      const key = `${playerId}:teleport`;
      const last = trailLogLimiterRef.current.get(key) ?? 0;
      if (now - last < TRAIL_LOG_RATE_LIMIT_MS) return;
      trailLogLimiterRef.current.set(key, now);
      console.debug("[trail] teleport break", { userId: playerId, distance, coordMode });
    },
    []
  );

  // Live trails are derived from /players polling with passenger/vehicle gating.
  useEffect(() => {
    const now = Date.now();
    const trails = playerTrailsRef.current;
    const activeUserIds = new Set<number>();
    let didUpdate = false;

    for (const player of players) {
      if (!Number.isFinite(player.userId)) continue;
      activeUserIds.add(player.userId);

      const state =
        trails.get(player.userId) ?? {
          segments: [],
          lastPoint: null,
          active: false,
          lastValidVehicle: undefined,
        };
      const passenger = isPassenger(player);
      if (passenger) {
        state.lastValidVehicle = undefined;
      }
      const eligible = shouldRenderTrail(player, state, now);

      if (!eligible) {
        logTrailSuppressed(player, passenger ? "passenger" : "vehicle", now);
        if (state.active || state.lastPoint) {
          state.active = false;
          state.lastPoint = null;
          didUpdate = true;
        }
        pruneTrailState(state, now);
        trails.set(player.userId, state);
        continue;
      }

      const point = buildTrailPoint(player, now);
      if (!point) continue;
      if (!state.active) {
        state.lastPoint = null;
        state.active = true;
      }

      const lastPoint = state.lastPoint;
      const samePoint =
        lastPoint &&
        Math.hypot(point.plotX - lastPoint.plotX, point.plotY - lastPoint.plotY) <= ZERO_SEGMENT_THRESHOLD;
      if (!samePoint) {
        let teleport = false;
        if (lastPoint) {
          teleport = isTeleport(lastPoint, point);
          if (teleport) {
            const distance = hasWorldCoords(lastPoint) && hasWorldCoords(point)
              ? Math.hypot((point.worldX ?? 0) - (lastPoint.worldX ?? 0), (point.worldZ ?? 0) - (lastPoint.worldZ ?? 0))
              : Math.hypot(point.plotX - lastPoint.plotX, point.plotY - lastPoint.plotY);
            logTeleportBreak(player.userId, distance, point.coordMode, now);
          }
        }
        if (!lastPoint || teleport || state.segments.length === 0) {
          state.segments.push([point]);
        } else {
          state.segments[state.segments.length - 1].push(point);
        }
        pruneTrailState(state, now);
        didUpdate = true;
      }

      state.lastPoint = point;
      pruneTrailState(state, now);
      trails.set(player.userId, state);
    }

    for (const [userId] of trails) {
      if (!activeUserIds.has(userId)) {
        trails.delete(userId);
        didUpdate = true;
      }
    }

    if (didUpdate) {
      setTrailVersion((prev) => prev + 1);
    }
  }, [players, buildTrailPoint, logTrailSuppressed, logTeleportBreak]);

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
        const passenger = isPassenger(player);
        const color = passenger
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

  const trackFeatureCollection = useMemo<PlayerTrackFeatureCollection>(() => {
    if (!extent || selectedUserId === null) {
      return { type: "FeatureCollection", features: [] };
    }

    const segments: GeoJSON.Feature<GeoJSON.LineString, PlayerTrackFeatureProperties>[] = [];
    const state = playerTrailsRef.current.get(selectedUserId);
    if (!state) {
      return { type: "FeatureCollection", features: [] };
    }
    for (const segment of state.segments) {
      if (segment.length < 2) continue;
      for (let i = 1; i < segment.length; i += 1) {
        const start = segment[i - 1];
        const end = segment[i];
        const dx = end.plotX - start.plotX;
        const dy = end.plotY - start.plotY;
        if (Math.hypot(dx, dy) <= ZERO_SEGMENT_THRESHOLD) continue;

        const startLngLat = worldPointToLngLat({ x: start.plotX, z: start.plotY });
        const endLngLat = worldPointToLngLat({ x: end.plotX, z: end.plotY });
        if (!startLngLat || !endLngLat) continue;
        if (
          Math.abs(startLngLat[0] - endLngLat[0]) <= ZERO_SEGMENT_THRESHOLD &&
          Math.abs(startLngLat[1] - endLngLat[1]) <= ZERO_SEGMENT_THRESHOLD
        ) {
          continue;
        }

        segments.push({
          type: "Feature",
          geometry: {
            type: "LineString",
            coordinates: [startLngLat, endLngLat],
          },
          properties: {
            ts: end.ts,
            speedMph:
              typeof end.speedMph === "number"
                ? end.speedMph
                : typeof start.speedMph === "number"
                  ? start.speedMph
                  : null,
          },
        });
      }
    }

    const cappedSegments =
      segments.length > MAX_TRACK_SEGMENTS
        ? segments.slice(segments.length - MAX_TRACK_SEGMENTS)
        : segments;
    return { type: "FeatureCollection", features: cappedSegments };
  }, [extent, selectedUserId, trailVersion, worldPointToLngLat]);

  useEffect(() => {
    trackFeatureCollectionRef.current = trackFeatureCollection;
    const map = mapRef.current;
    if (!map || !mapReady || !extent) return;
    const source = map.getSource("player-track") as GeoJSONSource | undefined;
    if (source) {
      source.setData(trackFeatureCollection);
    }
  }, [mapReady, mapRef, trackFeatureCollection, extent]);

  const devLogStopsSourceWrite = useCallback(
    (
      label: string,
      data: GeoJSON.FeatureCollection<GeoJSON.Point, StopFeatureProperties>
    ) => {
      if (!import.meta.env.DEV) return;
      const sample = data.features.slice(0, 5).map((feature) => ({
        name: feature.properties.name,
        coordinates: feature.geometry.coordinates,
      }));
      console.debug(`[map] stops source write: ${label}`, {
        sourceId: STOPS_SOURCE_ID,
        layerId: STOPS_LAYER_ID,
        sample,
      });
      const hasSuspiciousCoordinate = sample.some((entry) => {
        const [lng, lat] = entry.coordinates;
        return Math.abs(lng) > 1000 || Math.abs(lat) > 1000;
      });
      if (hasSuspiciousCoordinate) {
        console.error(
          "[map] Stops coordinates look like world coords / double-transform",
          { label, sample }
        );
      }
    },
    []
  );

  const writeStopsSourceData = useCallback(
    (
      map: MapLibreMap,
      label: string,
      stackTag: string,
      data: GeoJSON.FeatureCollection<GeoJSON.Point, StopFeatureProperties>
    ) => {
      const sourceCandidate = map.getSource(STOPS_SOURCE_ID);
      if (!sourceCandidate) {
        console.error("[map] stops source missing before setData", {
          sourceId: STOPS_SOURCE_ID,
          label,
          stackTag,
          mapInstanceId: mapInstanceIdRef.current,
        });
        return false;
      }
      const maybeGeoJsonSource = sourceCandidate as Partial<GeoJSONSource> & {
        setData?: unknown;
      };
      if (typeof maybeGeoJsonSource.setData !== "function") {
        console.error("[map] stops source is not a GeoJSON source", {
          sourceId: STOPS_SOURCE_ID,
          label,
          stackTag,
          sourceType: (sourceCandidate as { type?: unknown }).type ?? "unknown",
        });
        return false;
      }
      devLogStopsSourceWrite(`${label}:${stackTag}`, data);
      (maybeGeoJsonSource as GeoJSONSource).setData(data);
      return true;
    },
    [devLogStopsSourceWrite]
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
        fallbackBounds: WORLD_BOUNDS,
      });
    const built = buildStopsGeoJson(toStopLngLat);
    const sampledStopConversions = stopsWorld.slice(0, 10).map((stop) => ({
      name: stop.name,
      world: { x: stop.x, z: stop.z },
      converted: toStopLngLat({ x: stop.x, z: stop.z }),
    }));

    if (import.meta.env.DEV) {
      console.debug("[map] stops geojson built", {
        featureCount: built.features.length,
        extent,
        sampledStopConversions,
        sample: built.features.slice(0, 3).map((feature) => ({
          name: feature.properties.name,
          coordinates: feature.geometry.coordinates,
        })),
      });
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
    if (hasOutOfRangeFeature) {
      console.error("[map] stop coordinates out of expected overlay range; skipping setData", {
        overlayCoordSpace,
        extent,
        sampledStopConversions,
        sample: built.features.slice(0, 3).map((feature) => ({
          name: feature.properties.name,
          coordinates: feature.geometry.coordinates,
        })),
      });
      return;
    }

    stopsFeatureCollectionRef.current = built;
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
        fallbackBounds: WORLD_BOUNDS,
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
        fallbackBounds: WORLD_BOUNDS,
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
      prev.routesText !== next.routesText ||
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

  const centerRequestUserId = centerOnUserRequest?.userId ?? null;
  const centerRequestNonce = centerOnUserRequest?.nonce ?? null;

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
    }
    if (!showStops) {
      updateStopHoverState(null);
      if (!hoverRef.current) {
        map.getCanvas().style.cursor = "";
      }
    }
  }, [showStops, mapReady, mapRef, updateStopHoverState]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    if (map.getLayer("bg")) {
      map.setPaintProperty("bg", "background-color", backgroundColor);
    }
    if (map.getLayer("players-selected-ring")) {
      map.setPaintProperty("players-selected-ring", "circle-stroke-color", highlightColor);
    }
    if (map.getLayer(STOPS_LAYER_ID)) {
      map.setPaintProperty(STOPS_LAYER_ID, "circle-color", stopFillColor);
      map.setPaintProperty(STOPS_LAYER_ID, "circle-stroke-color", stopStrokeColor);
    }
  }, [backgroundColor, highlightColor, mapReady, mapRef, stopFillColor, stopStrokeColor]);

  useEffect(() => {
    const map = mapRef.current;
    const container = mapContainerRef.current;
    if (!map || !container || !mapReady) return undefined;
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

    const map = new maplibregl.Map({
      container,
      style: buildBaseStyle(backgroundColor),
      center: [
        (extent.minLng + extent.maxLng) / 2,
        (extent.minLat + extent.maxLat) / 2,
      ],
      zoom: 0,
      minZoom: MIN_ZOOM,
      maxZoom: MAX_ZOOM,
      renderWorldCopies: false,
      dragRotate: false,
      pitchWithRotate: false,
      dragPan: true,
      scrollZoom: true,
      doubleClickZoom: true,
      touchZoomRotate: true,
      attributionControl: false,
    });
    mapRef.current = map;
    mapInstanceIdRef.current += 1;
    stopsFeatureCollectionRef.current = {
      type: "FeatureCollection",
      features: [],
    };
    stopsBuiltExtentKeyRef.current = null;
    stopsBuildCountRef.current = 0;
    stopsBuildDepsRef.current = null;
    didLogWorldToLngLatSampleRef.current = false;
    lastPlayerPathLogKeyRef.current = null;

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
      const nameRaw = feature.properties?.name;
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
      return { name, routesText, x: event.point.x, y: event.point.y };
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

    const handleMapClick = (event: MapMouseEvent) => {
      const hit = map.queryRenderedFeatures(event.point, { layers: ["players-dots"] });
      if (hit.length === 0) {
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
    map.on("load", () => {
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
        url: MAP_IMAGE_URL,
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
        url: MAP_IMAGE_MID_URL,
        coordinates: getImageCoords(extent),
      });
      map.addLayer({
        id: "base-mid-layer",
        type: "raster",
        source: "base-mid",
        minzoom: 2.5,
        maxzoom: 5,
        paint: { "raster-resampling": "linear", "raster-fade-duration": 0 },
      });

      const hiSources = [
        { id: "q0", extent: q0 },
        { id: "q1", extent: q1 },
        { id: "q2", extent: q2 },
        { id: "q3", extent: q3 },
      ];
      hiSources.forEach((source) => {
        map.addSource(`base-hi-${source.id}`, {
          type: "image",
          url: MAP_IMAGE_HI_URL(source.id),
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

      map.addSource("player-track", {
        type: "geojson",
        data: trackFeatureCollectionRef.current,
      });
      map.addLayer({
        id: "player-track-line",
        type: "line",
        source: "player-track",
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
          "line-color": [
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
          ],
        },
      });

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

      const existingStopsSource = map.getSource(STOPS_SOURCE_ID) as GeoJSONSource | undefined;
      if (!existingStopsSource) {
        devLogStopsSourceWrite("load:addSource", stopsFeatureCollectionRef.current);
        map.addSource(STOPS_SOURCE_ID, {
          type: "geojson",
          data: stopsFeatureCollectionRef.current,
        });
      }

      if (!map.getLayer(STOPS_LAYER_ID)) {
        map.addLayer({
          id: STOPS_LAYER_ID,
          type: "circle",
          source: STOPS_SOURCE_ID,
          layout: {
            visibility: showStopsRef.current ? "visible" : "none",
          },
          paint: {
            "circle-radius": [
              "interpolate",
              ["linear"],
              ["zoom"],
              9,
              2.25,
              13,
              3.25,
              16,
              4,
            ],
            "circle-color": stopFillColor,
            "circle-stroke-color": stopStrokeColor,
            "circle-stroke-width": 1.25,
            "circle-opacity": 0.92,
          },
        });
      }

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
      map.off("click", handleMapClick);
      map.on("mousemove", "players-dots", handleMove);
      map.on("mouseleave", "players-dots", handleLeave);
      map.on("click", "players-dots", handleDotClick);
      map.on("mouseenter", STOPS_LAYER_ID, handleStopEnter);
      map.on("mousemove", STOPS_LAYER_ID, handleStopMove);
      map.on("mouseleave", STOPS_LAYER_ID, handleStopLeave);
      map.on("click", handleMapClick);

      setMapReady(true);
    });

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
      map.off("click", handleMapClick);
      map.off("dragstart", registerInteraction);
      map.off("zoomstart", registerInteraction);
      map.off("rotatestart", registerInteraction);
      map.off("pitchstart", registerInteraction);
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
    devLogStopsSourceWrite,
    defaultViewRef,
    boundsRef,
    extent,
    scheduleAutoFit,
    containerReady,
    startEnsureInitialFit,
    stopFillColor,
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
            <div className="tooltip-row">
              <span className="username-link">{stopHoverState.name}</span>
            </div>
            <div className="tooltip-row">
              <span className="pill">Routes: {stopHoverState.routesText}</span>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
};

export default LiveMapMaplibre;
