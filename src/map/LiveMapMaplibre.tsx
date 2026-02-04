import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import maplibregl, {
  type GeoJSONSource,
  type Map as MapLibreMap,
  type MapLayerMouseEvent,
  type MapMouseEvent,
  type StyleSpecification,
} from "maplibre-gl";
import { useTheme } from "../ThemeContext";
import { getRoleColor } from "../utils/roleColor";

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
  cash?: number | null;
  routeCode?: string | null;
  freedriveEnabled?: boolean | null;
};

export type DotSize = "small" | "medium" | "large";

export type LiveMapMaplibreProps = {
  players: LiveMapPlayer[];
  selectedUserId: number | null;
  onSelectUserId: (userId: number | null) => void;
  followSelected?: boolean;
  className?: string;
  dotRadius?: number;
  zoomToCursor?: boolean;
  mapRef?: React.MutableRefObject<MapLibreMap | null>;
  defaultViewRef?: React.MutableRefObject<{ center: [number, number]; zoom: number } | null>;
};

type HoverState = {
  userId: number;
  x: number;
  y: number;
};

type PlayerFeatureProperties = {
  userId: number;
  color: string;
};

const WORLD_MIN_X = 0;
const WORLD_MAX_X = 1000;
const WORLD_MIN_Y = 0;
const WORLD_MAX_Y = 1000;

export const WORLD_BOUNDS: maplibregl.LngLatBoundsLike = [
  [WORLD_MIN_X, WORLD_MIN_Y],
  [WORLD_MAX_X, WORLD_MAX_Y],
];

const IMAGE_COORDS: [[number, number], [number, number], [number, number], [number, number]] = [
  [WORLD_MIN_X, WORLD_MAX_Y],
  [WORLD_MAX_X, WORLD_MAX_Y],
  [WORLD_MAX_X, WORLD_MIN_Y],
  [WORLD_MIN_X, WORLD_MIN_Y],
];

const MIN_ZOOM = -2;
const MAX_ZOOM = 6;
const ZOOM_FACTOR = 1.1;
const BASE_CENTER: [number, number] = [WORLD_MAX_X / 2, WORLD_MAX_Y / 2];

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

const toWorldCoords = (mapX: number, mapY: number) => {
  const mx = clamp(mapX, 0, 1);
  const my = clamp(mapY, 0, 1);
  return [mx * WORLD_MAX_X, (1 - my) * WORLD_MAX_Y] as [number, number];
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
  selectedUserId,
  onSelectUserId,
  followSelected = false,
  className,
  dotRadius = 6,
  zoomToCursor = true,
  mapRef: externalMapRef,
  defaultViewRef,
}) => {
  const { theme } = useTheme();
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const internalMapRef = useRef<MapLibreMap | null>(null);
  const mapRef = externalMapRef ?? internalMapRef;
  const [mapReady, setMapReady] = useState(false);
  const selectedUserIdRef = useRef<number | null>(selectedUserId);
  const onSelectUserIdRef = useRef(onSelectUserId);
  const hoverRef = useRef<HoverState | null>(null);
  const [hoverState, setHoverState] = useState<HoverState | null>(null);
  const playerByIdRef = useRef<Map<number, LiveMapPlayer>>(new Map());
  const featureCollectionRef = useRef<
    GeoJSON.FeatureCollection<GeoJSON.Point, PlayerFeatureProperties>
  >({
    type: "FeatureCollection",
    features: [],
  } as GeoJSON.FeatureCollection<GeoJSON.Point, PlayerFeatureProperties>);

  const backgroundColor = theme === "light" ? "#e6ebf5" : "#0b1220";
  const highlightColor = theme === "light" ? "#2563eb" : "#60a5fa";
  const borderColor = theme === "light" ? "#0b0f1e" : "#0b0f1e";

  useEffect(() => {
    selectedUserIdRef.current = selectedUserId;
  }, [selectedUserId]);

  useEffect(() => {
    onSelectUserIdRef.current = onSelectUserId;
  }, [onSelectUserId]);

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

  const featureCollection = useMemo<
    GeoJSON.FeatureCollection<GeoJSON.Point, PlayerFeatureProperties>
  >(() => {
    const features = players
      .map((player) => {
        const mapX = player.position?.mapX;
        const mapY = player.position?.mapY;
        if (typeof mapX !== "number" || typeof mapY !== "number") return null;
        if (!Number.isFinite(mapX) || !Number.isFinite(mapY)) return null;
        const [lng, lat] = toWorldCoords(mapX, mapY);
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
  }, [players]);

  useEffect(() => {
    featureCollectionRef.current = featureCollection;
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const source = map.getSource("players") as GeoJSONSource | undefined;
    if (source) {
      source.setData(featureCollection);
    }
  }, [featureCollection, mapReady, mapRef]);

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

  const getPlayerCoords = useCallback((userId: number) => {
    const player = playerByIdRef.current.get(userId);
    const mapX = player?.position?.mapX;
    const mapY = player?.position?.mapY;
    if (typeof mapX !== "number" || typeof mapY !== "number") return null;
    if (!Number.isFinite(mapX) || !Number.isFinite(mapY)) return null;
    return toWorldCoords(mapX, mapY);
  }, []);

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
    if (map.getLayer("bg")) {
      map.setPaintProperty("bg", "background-color", backgroundColor);
    }
    if (map.getLayer("players-selected-ring")) {
      map.setPaintProperty("players-selected-ring", "circle-stroke-color", highlightColor);
    }
  }, [backgroundColor, highlightColor, mapReady, mapRef]);

  useEffect(() => {
    const map = mapRef.current;
    const container = mapContainerRef.current;
    if (!map || !container || !mapReady) return undefined;
    if (zoomToCursor) {
      map.scrollZoom.enable();
      return undefined;
    }

    map.scrollZoom.disable();
    const zoomStep = Math.log2(ZOOM_FACTOR);
    const handleWheel = (event: WheelEvent) => {
      event.preventDefault();
      const current = map.getZoom();
      const next = Math.max(
        MIN_ZOOM,
        Math.min(MAX_ZOOM, current + (event.deltaY < 0 ? zoomStep : -zoomStep))
      );
      if (next === current) return;
      map.easeTo({ zoom: next, center: map.getCenter(), duration: 0 });
    };
    container.addEventListener("wheel", handleWheel, { passive: false });
    return () => {
      container.removeEventListener("wheel", handleWheel);
    };
  }, [zoomToCursor, mapReady, mapRef]);

  useEffect(() => {
    const container = mapContainerRef.current;
    if (!container || mapRef.current) return;

    const map = new maplibregl.Map({
      container,
      style: buildBaseStyle(backgroundColor),
      center: BASE_CENTER,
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

    map.touchZoomRotate.disableRotation();
    map.dragRotate.disable();

    const resizeObserver = new ResizeObserver(() => {
      map.resize();
    });
    resizeObserver.observe(container);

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
      map.getCanvas().style.cursor = "";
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

    map.on("load", () => {
      // TODO: Replace this image source with raster tiles for higher-res zoom.
      map.addSource("base-image", {
        type: "image",
        url: "/map/base.png",
        coordinates: IMAGE_COORDS,
      });
      map.addLayer({
        id: "base-image-layer",
        type: "raster",
        source: "base-image",
        paint: { "raster-resampling": "linear", "raster-fade-duration": 0 },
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

      map.fitBounds(WORLD_BOUNDS, { padding: 40, duration: 0 });
      map.setMaxBounds(WORLD_BOUNDS);
      if (defaultViewRef) {
        const center = map.getCenter();
        defaultViewRef.current = { center: [center.lng, center.lat], zoom: map.getZoom() };
      }

      map.on("mousemove", "players-dots", handleMove);
      map.on("mouseleave", "players-dots", handleLeave);
      map.on("click", "players-dots", handleDotClick);
      map.on("click", handleMapClick);

      setMapReady(true);
    });

    return () => {
      resizeObserver.disconnect();
      map.remove();
      mapRef.current = null;
      setMapReady(false);
    };
  }, [backgroundColor, borderColor, highlightColor, mapRef, updateHoverState, defaultViewRef]);

  const hoverPlayer = hoverState ? playerById.get(hoverState.userId) : null;
  const milesValue = typeof hoverPlayer?.miles === "number" ? hoverPlayer.miles : 0;
  const speedSource =
    typeof hoverPlayer?.speed === "number"
      ? hoverPlayer.speed
      : typeof hoverPlayer?.speedMph === "number"
        ? hoverPlayer.speedMph
        : null;
  const speedDisplay = speedSource === null ? null : `${Math.round(speedSource)} mph`;

  const wrapperClassName = className ? `live-map-root ${className}` : "live-map-root";

  return (
    <div className={wrapperClassName}>
      <div className="maplibre-container" ref={mapContainerRef} />
      <div className="map-tooltip-layer">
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
      </div>
    </div>
  );
};

export default LiveMapMaplibre;
