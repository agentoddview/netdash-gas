import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Map as MapLibreMap, GeoJSONSource } from "maplibre-gl";
import {
  isRoutePathCaptureActive,
  type RoutePathCaptureRecord,
  type RoutePathCaptureStartInput,
} from "../../api/routePathCapture";
import {
  useActiveRoutePathCapture,
  useExportRoutePathCaptureMutation,
  useRoutePathCapture,
  useStartRoutePathCaptureMutation,
  useStopRoutePathCaptureMutation,
} from "../../hooks/useRoutePathCapture";
import { mapXYToLngLat, type MapExtent } from "../../map/coords";
import "./RoutePathCapturePanel.css";

type ServerOption = {
  serverId: string;
  label: string;
};

type RecentCapture = {
  id: string;
  routeCode: string | null;
  serverId: string | null;
  at: string;
};

type RoutePathCapturePanelProps = {
  serverId: string | null;
  serverOptions: ServerOption[];
  selectedPlayerId: number | null;
  selectedPlayerLabel?: string | null;
  mapRef: React.MutableRefObject<MapLibreMap | null>;
};

const ADMIN_MODE_STORAGE_KEY = "NETDASH_ADMIN_MODE";
const RECENT_CAPTURES_STORAGE_KEY = "netdash.routePathCapture.recent";
const CAPTURE_PREVIEW_SOURCE_ID = "netdash-admin-route-capture-preview-src";
const CAPTURE_PREVIEW_LAYER_ID = "netdash-admin-route-capture-preview-layer";
const IMPORTED_TRAIL_SOURCE_ID = "netdash-admin-imported-trail-src";
const IMPORTED_TRAIL_LAYER_ID = "netdash-admin-imported-trail-layer";
const ROUTE_RUN_LAYER_ID = "route-run-layer";

type ImportedTrail = {
  fileName: string;
  coordinates: [number, number][];
};

const isLocalDevHost = (hostname: string): boolean =>
  hostname === "localhost" || hostname === "127.0.0.1" || hostname === "::1";

const isAdminToolsEnabled = (): boolean => {
  const envFlag = import.meta.env.VITE_ADMIN_TOOLS === "1";
  if (envFlag) return true;
  if (typeof window === "undefined") return false;
  try {
    const storageFlag = window.localStorage.getItem(ADMIN_MODE_STORAGE_KEY) === "1";
    if (storageFlag) return true;
  } catch {
    // Ignore localStorage read errors.
  }
  return isLocalDevHost(window.location.hostname);
};

const trimToNull = (value: string): string | null => {
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
};

const parsePositiveInteger = (value: string): number | null => {
  const parsed = Number(value.trim());
  if (!Number.isFinite(parsed) || parsed <= 0) return null;
  return Math.trunc(parsed);
};

const readRecentCaptures = (): RecentCapture[] => {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(RECENT_CAPTURES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((entry) => {
        if (!entry || typeof entry !== "object") return null;
        const row = entry as Record<string, unknown>;
        const id = typeof row.id === "string" ? row.id.trim() : "";
        if (!id) return null;
        return {
          id,
          routeCode: typeof row.routeCode === "string" ? row.routeCode : null,
          serverId: typeof row.serverId === "string" ? row.serverId : null,
          at: typeof row.at === "string" ? row.at : new Date().toISOString(),
        } as RecentCapture;
      })
      .filter((entry): entry is RecentCapture => entry !== null)
      .slice(0, 5);
  } catch {
    return [];
  }
};

const writeRecentCaptures = (captures: RecentCapture[]) => {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(RECENT_CAPTURES_STORAGE_KEY, JSON.stringify(captures.slice(0, 5)));
  } catch {
    // Ignore localStorage write errors.
  }
};

const formatTimestampForFilename = (date = new Date()): string => {
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, "0");
  const dd = String(date.getDate()).padStart(2, "0");
  const hh = String(date.getHours()).padStart(2, "0");
  const mi = String(date.getMinutes()).padStart(2, "0");
  const ss = String(date.getSeconds()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}_${hh}-${mi}-${ss}`;
};

const sanitizeForFilename = (value: string | null | undefined): string => {
  const trimmed = typeof value === "string" ? value.trim() : "";
  const normalized = trimmed.length > 0 ? trimmed : "unknown";
  return normalized.replace(/[^a-zA-Z0-9_-]+/g, "-");
};

const copyText = async (text: string) => {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return;
  }
  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.style.position = "fixed";
  textarea.style.opacity = "0";
  document.body.appendChild(textarea);
  textarea.select();
  document.execCommand("copy");
  document.body.removeChild(textarea);
};

const pointsToLineCoordinates = (
  points: RoutePathCaptureRecord["points"]
): [number, number][] =>
  points
    .map((point) => {
      const lng = point.lng;
      const lat = point.lat;
      if (
        typeof lng !== "number" ||
        typeof lat !== "number" ||
        !Number.isFinite(lng) ||
        !Number.isFinite(lat)
      ) {
        return null;
      }
      return [lng, lat] as [number, number];
    })
    .filter((value): value is [number, number] => value !== null);

const isFiniteLngLat = (lng: number, lat: number): boolean =>
  Number.isFinite(lng) &&
  Number.isFinite(lat) &&
  lng >= -180 &&
  lng <= 180 &&
  lat >= -90 &&
  lat <= 90;

const isLikelyNormalizedMapCoord = (value: number): boolean =>
  Number.isFinite(value) && value >= -0.25 && value <= 1.25;

const deriveExtentFromMap = (map: MapLibreMap): MapExtent | null => {
  const style = map.getStyle();
  if (!style || !style.sources) return null;
  const sourceCandidates = ["base-low", "base-mid", "base-hi-q0"];
  for (const sourceId of sourceCandidates) {
    const source = (style.sources as Record<string, unknown>)[sourceId];
    if (!source || typeof source !== "object") continue;
    const row = source as { type?: unknown; coordinates?: unknown };
    if (row.type !== "image" || !Array.isArray(row.coordinates) || row.coordinates.length < 4) {
      continue;
    }
    const corners = row.coordinates
      .map((coord) => {
        if (!Array.isArray(coord) || coord.length < 2) return null;
        const lng = typeof coord[0] === "number" ? coord[0] : Number(coord[0]);
        const lat = typeof coord[1] === "number" ? coord[1] : Number(coord[1]);
        if (!isFiniteLngLat(lng, lat)) return null;
        return [lng, lat] as [number, number];
      })
      .filter((coord): coord is [number, number] => coord !== null);
    if (corners.length < 4) continue;
    const lngs = corners.map((corner) => corner[0]);
    const lats = corners.map((corner) => corner[1]);
    return {
      minLng: Math.min(...lngs),
      maxLng: Math.max(...lngs),
      minLat: Math.min(...lats),
      maxLat: Math.max(...lats),
    };
  }
  return null;
};

const parseCoordinatesPair = (value: unknown): [number, number] | null => {
  if (!Array.isArray(value) || value.length < 2) return null;
  const lng = typeof value[0] === "number" ? value[0] : Number(value[0]);
  const lat = typeof value[1] === "number" ? value[1] : Number(value[1]);
  if (!isFiniteLngLat(lng, lat)) return null;
  return [lng, lat];
};

const parsePointLike = (value: unknown, extent: MapExtent | null): [number, number] | null => {
  if (!value || typeof value !== "object") return null;
  const row = value as Record<string, unknown>;
  const lngRaw = row.lng ?? row.lon ?? row.longitude ?? row.mapLng ?? row.map_lng;
  const latRaw = row.lat ?? row.latitude ?? row.mapLat ?? row.map_lat;
  if (lngRaw !== undefined && latRaw !== undefined) {
    const lng = typeof lngRaw === "number" ? lngRaw : Number(lngRaw);
    const lat = typeof latRaw === "number" ? latRaw : Number(latRaw);
    if (isFiniteLngLat(lng, lat)) return [lng, lat];
    if (
      extent &&
      isLikelyNormalizedMapCoord(lng) &&
      isLikelyNormalizedMapCoord(lat)
    ) {
      return mapXYToLngLat(lng, lat, extent);
    }
  }
  const mapXRaw = row.mapX ?? row.map_x;
  const mapYRaw = row.mapY ?? row.map_y;
  if (extent && mapXRaw !== undefined && mapYRaw !== undefined) {
    const mapX = typeof mapXRaw === "number" ? mapXRaw : Number(mapXRaw);
    const mapY = typeof mapYRaw === "number" ? mapYRaw : Number(mapYRaw);
    if (isLikelyNormalizedMapCoord(mapX) && isLikelyNormalizedMapCoord(mapY)) {
      return mapXYToLngLat(mapX, mapY, extent);
    }
  }
  if (row.coordinates !== undefined) {
    return parseCoordinatesPair(row.coordinates);
  }
  return null;
};

const dedupeSequential = (coordinates: [number, number][]): [number, number][] => {
  if (coordinates.length <= 1) return coordinates;
  const next: [number, number][] = [];
  for (const coord of coordinates) {
    const prev = next[next.length - 1];
    if (!prev || prev[0] !== coord[0] || prev[1] !== coord[1]) {
      next.push(coord);
    }
  }
  return next;
};

const extractCoordinatesFromExportJson = (
  value: unknown,
  extent: MapExtent | null
): [number, number][] => {
  const collectFromArray = (entries: unknown[]): [number, number][] =>
    entries
      .map((entry) => parsePointLike(entry, extent) ?? parseCoordinatesPair(entry))
      .filter((entry): entry is [number, number] => entry !== null);

  const parseLineGeometry = (geometry: unknown): [number, number][] => {
    if (!geometry || typeof geometry !== "object") return [];
    const row = geometry as Record<string, unknown>;
    const type = typeof row.type === "string" ? row.type : "";
    if (type === "LineString" && Array.isArray(row.coordinates)) {
      return collectFromArray(row.coordinates);
    }
    return [];
  };

  if (Array.isArray(value)) {
    return dedupeSequential(collectFromArray(value));
  }

  if (!value || typeof value !== "object") {
    return [];
  }

  const row = value as Record<string, unknown>;
  const rootType = typeof row.type === "string" ? row.type : "";
  if (rootType === "FeatureCollection" && Array.isArray(row.features)) {
    const featureCoords: [number, number][] = [];
    for (const feature of row.features) {
      if (!feature || typeof feature !== "object") continue;
      const featureRow = feature as Record<string, unknown>;
      featureCoords.push(...parseLineGeometry(featureRow.geometry));
    }
    if (featureCoords.length > 0) {
      return dedupeSequential(featureCoords);
    }
  }
  if (rootType === "Feature") {
    const coords = parseLineGeometry(row.geometry);
    if (coords.length > 0) {
      return dedupeSequential(coords);
    }
  }
  if (rootType === "LineString" && Array.isArray(row.coordinates)) {
    return dedupeSequential(collectFromArray(row.coordinates));
  }

  const captureLike = row.capture ?? row.data ?? row.result ?? row.path ?? row.routePath ?? row.route_path;
  if (captureLike && typeof captureLike === "object") {
    const nested = extractCoordinatesFromExportJson(captureLike, extent);
    if (nested.length > 0) return nested;
  }

  const points = row.points ?? row.pathPoints ?? row.path_points ?? row.track ?? row.trackPoints ?? row.coordinates;
  if (Array.isArray(points)) {
    const coords = dedupeSequential(collectFromArray(points));
    if (coords.length > 0) return coords;
  }

  return [];
};

const RoutePathCapturePanel: React.FC<RoutePathCapturePanelProps> = ({
  serverId,
  serverOptions,
  selectedPlayerId,
  selectedPlayerLabel = null,
  mapRef,
}) => {
  const [isVisible, setIsVisible] = useState<boolean>(() => isAdminToolsEnabled());
  const [selectedServerId, setSelectedServerId] = useState<string>(serverId ?? "");
  const [routeCodeInput, setRouteCodeInput] = useState("");
  const [vehicleInput, setVehicleInput] = useState("");
  const [noteInput, setNoteInput] = useState("");
  const [robloxUserIdInput, setRobloxUserIdInput] = useState("");
  const [activeCaptureId, setActiveCaptureId] = useState<string | null>(null);
  const [latestExportJson, setLatestExportJson] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [panelError, setPanelError] = useState<string | null>(null);
  const [recentCaptures, setRecentCaptures] = useState<RecentCapture[]>(() => readRecentCaptures());
  const [showRecent, setShowRecent] = useState(false);
  const [snapPreviewEnabled, setSnapPreviewEnabled] = useState(false);
  const [importedTrail, setImportedTrail] = useState<ImportedTrail | null>(null);
  const importFileInputRef = useRef<HTMLInputElement | null>(null);
  const typedRobloxUserId = useMemo(() => parsePositiveInteger(robloxUserIdInput), [robloxUserIdInput]);
  const activeRobloxUserId = selectedPlayerId ?? typedRobloxUserId;

  const activeCaptureQuery = useActiveRoutePathCapture(selectedServerId || null, activeRobloxUserId, {
    enabled: isVisible,
    pollMs: 10_000,
  });
  const captureQuery = useRoutePathCapture(activeCaptureId, {
    enabled: isVisible && activeCaptureId !== null,
    pollMs: 2_000,
  });

  const startMutation = useStartRoutePathCaptureMutation();
  const stopMutation = useStopRoutePathCaptureMutation();
  const exportMutation = useExportRoutePathCaptureMutation();

  useEffect(() => {
    if (typeof window === "undefined") return;
    const refresh = () => setIsVisible(isAdminToolsEnabled());
    refresh();
    window.addEventListener("storage", refresh);
    window.addEventListener("focus", refresh);
    return () => {
      window.removeEventListener("storage", refresh);
      window.removeEventListener("focus", refresh);
    };
  }, []);

  useEffect(() => {
    if (selectedServerId.trim().length === 0 && serverId) {
      setSelectedServerId(serverId);
      return;
    }
    if (!selectedServerId) return;
    const inList = serverOptions.some((option) => option.serverId === selectedServerId);
    if (!inList) {
      setSelectedServerId(serverId ?? serverOptions[0]?.serverId ?? "");
    }
  }, [selectedServerId, serverId, serverOptions]);

  useEffect(() => {
    if (!activeCaptureId && activeCaptureQuery.data?.id) {
      setActiveCaptureId(activeCaptureQuery.data.id);
      if (!routeCodeInput && activeCaptureQuery.data.routeCode) {
        setRouteCodeInput(activeCaptureQuery.data.routeCode);
      }
    }
  }, [activeCaptureId, activeCaptureQuery.data?.id, activeCaptureQuery.data?.routeCode, routeCodeInput]);

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 1600);
    return () => window.clearTimeout(timer);
  }, [copied]);

  const currentCapture = captureQuery.data ?? activeCaptureQuery.data ?? null;
  const captureIsActive = isRoutePathCaptureActive(currentCapture);
  const pointCount = currentCapture?.pointCount ?? 0;
  const importedTrailPointCount = importedTrail?.coordinates.length ?? 0;
  const hasImportedTrail = importedTrailPointCount >= 2;

  const capturePreviewCoordinates = useMemo<[number, number][]>(() => {
    if (!captureQuery.data?.points?.length) return [];
    return pointsToLineCoordinates(captureQuery.data.points);
  }, [captureQuery.data?.points]);

  const shouldRenderPreview =
    isVisible &&
    snapPreviewEnabled &&
    captureIsActive &&
    !hasImportedTrail &&
    capturePreviewCoordinates.length >= 2;

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const lineCollection: GeoJSON.FeatureCollection<GeoJSON.LineString> = {
      type: "FeatureCollection",
      features: shouldRenderPreview
        ? [
            {
              type: "Feature",
              geometry: {
                type: "LineString",
                coordinates: capturePreviewCoordinates,
              },
              properties: {},
            },
          ]
        : [],
    };

    const ensurePreviewLayer = () => {
      if (!map.isStyleLoaded()) return;
      if (!shouldRenderPreview) {
        const existingSource = map.getSource(CAPTURE_PREVIEW_SOURCE_ID) as GeoJSONSource | undefined;
        if (existingSource) {
          existingSource.setData(lineCollection);
        }
        if (map.getLayer(CAPTURE_PREVIEW_LAYER_ID)) {
          map.setLayoutProperty(CAPTURE_PREVIEW_LAYER_ID, "visibility", "none");
        }
        return;
      }
      if (!map.getSource(CAPTURE_PREVIEW_SOURCE_ID)) {
        map.addSource(CAPTURE_PREVIEW_SOURCE_ID, {
          type: "geojson",
          lineMetrics: true,
          data: lineCollection,
        });
      }
      const source = map.getSource(CAPTURE_PREVIEW_SOURCE_ID) as GeoJSONSource | undefined;
      if (source) {
        source.setData(lineCollection);
      }
      if (!map.getLayer(CAPTURE_PREVIEW_LAYER_ID)) {
        map.addLayer(
          {
            id: CAPTURE_PREVIEW_LAYER_ID,
            type: "line",
            source: CAPTURE_PREVIEW_SOURCE_ID,
            layout: {
              visibility: shouldRenderPreview ? "visible" : "none",
              "line-cap": "round",
              "line-join": "round",
            },
            paint: {
              "line-color": "#ef4444",
              "line-opacity": 0.96,
              "line-width": [
                "interpolate",
                ["linear"],
                ["zoom"],
                9,
                2.5,
                13,
                4,
                16,
                6,
              ],
            },
          },
          map.getLayer("players-dots") ? "players-dots" : undefined
        );
      } else {
        map.setLayoutProperty(
          CAPTURE_PREVIEW_LAYER_ID,
          "visibility",
          shouldRenderPreview ? "visible" : "none"
        );
      }
      if (map.getLayer(CAPTURE_PREVIEW_LAYER_ID) && map.getLayer("players-dots")) {
        map.moveLayer(CAPTURE_PREVIEW_LAYER_ID, "players-dots");
      }
    };

    ensurePreviewLayer();
    map.on("styledata", ensurePreviewLayer);
    return () => {
      map.off("styledata", ensurePreviewLayer);
    };
  }, [capturePreviewCoordinates, mapRef, shouldRenderPreview]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const lineCollection: GeoJSON.FeatureCollection<GeoJSON.LineString> = {
      type: "FeatureCollection",
      features: hasImportedTrail && importedTrail
        ? [
            {
              type: "Feature",
              geometry: {
                type: "LineString",
                coordinates: importedTrail.coordinates,
              },
              properties: {
                fileName: importedTrail.fileName,
              },
            },
          ]
        : [],
    };

    const ensureImportedTrailLayer = () => {
      if (!map.isStyleLoaded()) return;
      if (!map.getSource(IMPORTED_TRAIL_SOURCE_ID)) {
        map.addSource(IMPORTED_TRAIL_SOURCE_ID, {
          type: "geojson",
          lineMetrics: true,
          data: lineCollection,
        });
      }
      const source = map.getSource(IMPORTED_TRAIL_SOURCE_ID) as GeoJSONSource | undefined;
      if (source) {
        source.setData(lineCollection);
      }
      if (!map.getLayer(IMPORTED_TRAIL_LAYER_ID)) {
        map.addLayer(
          {
            id: IMPORTED_TRAIL_LAYER_ID,
            type: "line",
            source: IMPORTED_TRAIL_SOURCE_ID,
            layout: {
              visibility: hasImportedTrail ? "visible" : "none",
              "line-cap": "round",
              "line-join": "round",
            },
            paint: {
              "line-color": "#ef4444",
              "line-opacity": 0.98,
              "line-width": [
                "interpolate",
                ["linear"],
                ["zoom"],
                9,
                3,
                13,
                5,
                16,
                7,
              ],
            },
          },
          map.getLayer("players-dots") ? "players-dots" : undefined
        );
      } else {
        map.setLayoutProperty(
          IMPORTED_TRAIL_LAYER_ID,
          "visibility",
          hasImportedTrail ? "visible" : "none"
        );
      }
      if (map.getLayer(IMPORTED_TRAIL_LAYER_ID) && map.getLayer("players-dots")) {
        map.moveLayer(IMPORTED_TRAIL_LAYER_ID, "players-dots");
      }
    };

    ensureImportedTrailLayer();
    map.on("styledata", ensureImportedTrailLayer);
    return () => {
      map.off("styledata", ensureImportedTrailLayer);
    };
  }, [hasImportedTrail, importedTrail, mapRef]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const applyTrailVisibility = () => {
      if (!map.isStyleLoaded()) return;
      if (map.getLayer(ROUTE_RUN_LAYER_ID)) {
        map.setLayoutProperty(ROUTE_RUN_LAYER_ID, "visibility", hasImportedTrail ? "none" : "visible");
      }
      if (map.getLayer(CAPTURE_PREVIEW_LAYER_ID)) {
        map.setLayoutProperty(
          CAPTURE_PREVIEW_LAYER_ID,
          "visibility",
          hasImportedTrail ? "none" : shouldRenderPreview ? "visible" : "none"
        );
      }
    };

    applyTrailVisibility();
    map.on("styledata", applyTrailVisibility);
    return () => {
      map.off("styledata", applyTrailVisibility);
    };
  }, [hasImportedTrail, mapRef, shouldRenderPreview]);

  useEffect(() => {
    return () => {
      const map = mapRef.current;
      if (!map) return;
      if (map.getLayer(CAPTURE_PREVIEW_LAYER_ID)) {
        map.removeLayer(CAPTURE_PREVIEW_LAYER_ID);
      }
      if (map.getSource(CAPTURE_PREVIEW_SOURCE_ID)) {
        map.removeSource(CAPTURE_PREVIEW_SOURCE_ID);
      }
      if (map.getLayer(IMPORTED_TRAIL_LAYER_ID)) {
        map.removeLayer(IMPORTED_TRAIL_LAYER_ID);
      }
      if (map.getSource(IMPORTED_TRAIL_SOURCE_ID)) {
        map.removeSource(IMPORTED_TRAIL_SOURCE_ID);
      }
    };
  }, [mapRef]);

  const addRecentCapture = useCallback((capture: RoutePathCaptureRecord | null) => {
    if (!capture) return;
    const nextEntry: RecentCapture = {
      id: capture.id,
      routeCode: capture.routeCode,
      serverId: capture.serverId,
      at: new Date().toISOString(),
    };
    setRecentCaptures((previous) => {
      const next = [nextEntry, ...previous.filter((entry) => entry.id !== nextEntry.id)].slice(0, 5);
      writeRecentCaptures(next);
      return next;
    });
  }, []);

  const selectedPlayerHint =
    selectedPlayerId !== null
      ? `${selectedPlayerLabel && selectedPlayerLabel.trim().length > 0 ? selectedPlayerLabel : "Selected player"} (${selectedPlayerId})`
      : null;

  const startCapture = async () => {
    setPanelError(null);
    const trimmedServerId = selectedServerId.trim();
    const trimmedRouteCode = routeCodeInput.trim();
    const robloxUserId = activeRobloxUserId;
    if (!trimmedServerId) {
      setPanelError("Server id is required.");
      return;
    }
    if (!trimmedRouteCode) {
      setPanelError("Route code is required.");
      return;
    }
    if (robloxUserId === null) {
      setPanelError("Valid robloxUserId is required.");
      return;
    }
    const payload: RoutePathCaptureStartInput = {
      serverId: trimmedServerId,
      robloxUserId,
      routeCode: trimmedRouteCode,
      vehicle: trimToNull(vehicleInput),
      note: trimToNull(noteInput),
    };
    try {
      const started = await startMutation.mutateAsync(payload);
      setActiveCaptureId(started.id);
      setLatestExportJson(null);
      addRecentCapture(started);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Failed to start capture.";
      setPanelError(message);
    }
  };

  const stopCapture = async () => {
    setPanelError(null);
    const captureId = currentCapture?.id ?? activeCaptureId;
    if (!captureId) {
      setPanelError("No active capture id.");
      return;
    }
    try {
      const stopped = await stopMutation.mutateAsync(captureId);
      if (stopped) {
        addRecentCapture(stopped);
        setActiveCaptureId(stopped.id);
      }
      captureQuery.refetch();
      activeCaptureQuery.refetch();
    } catch (error) {
      const message = error instanceof Error ? error.message : "Failed to stop capture.";
      setPanelError(message);
    }
  };

  const fetchExportPayload = async () => {
    setPanelError(null);
    const captureId = currentCapture?.id ?? activeCaptureId;
    if (!captureId) {
      throw new Error("No capture id selected for export.");
    }
    const exported = await exportMutation.mutateAsync(captureId);
    setLatestExportJson(exported.jsonText);
    return exported;
  };

  const exportCaptureJson = async () => {
    try {
      const exported = await fetchExportPayload();
      const routeCode = exported.routeCode ?? currentCapture?.routeCode ?? routeCodeInput.trim();
      const filename = `route-path_${sanitizeForFilename(routeCode)}_${formatTimestampForFilename()}.json`;
      const blob = new Blob([exported.jsonText], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      link.click();
      URL.revokeObjectURL(url);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Failed to export capture JSON.";
      setPanelError(message);
    }
  };

  const copyCaptureJson = async () => {
    try {
      const payload = latestExportJson ?? (await fetchExportPayload()).jsonText;
      await copyText(payload);
      setCopied(true);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Failed to copy capture JSON.";
      setPanelError(message);
    }
  };

  const handleImportJsonClick = () => {
    importFileInputRef.current?.click();
  };

  const clearImportedTrail = () => {
    setImportedTrail(null);
    setPanelError(null);
  };

  const handleImportFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    try {
      const jsonText = await file.text();
      const jsonValue = JSON.parse(jsonText) as unknown;
      const map = mapRef.current;
      const extent = map ? deriveExtentFromMap(map) : null;
      const coordinates = extractCoordinatesFromExportJson(jsonValue, extent);
      if (coordinates.length < 2) {
        setPanelError(
          "Imported JSON does not contain enough usable points (lng/lat or mapX/mapY)."
        );
        return;
      }
      setImportedTrail({
        fileName: file.name,
        coordinates,
      });
      setPanelError(null);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Failed to import JSON trail file.";
      setPanelError(message);
    }
  };

  if (!isVisible) return null;

  const statusBusy =
    startMutation.isPending ||
    stopMutation.isPending ||
    exportMutation.isPending ||
    captureQuery.isFetching ||
    activeCaptureQuery.isFetching;
  const captureIdDisplay = currentCapture?.id ?? activeCaptureId ?? "-";

  return (
    <section className="route-capture-panel" aria-label="Route Path Capture">
      <div className="route-capture-panel__header">
        <h4>Route Path Capture</h4>
        <span className={captureIsActive ? "route-capture-panel__status route-capture-panel__status--active" : "route-capture-panel__status"}>
          {captureIsActive ? "ACTIVE" : "IDLE"}
        </span>
      </div>

      <p className="route-capture-panel__status-line">
        Active capture: <strong>{captureIsActive ? "yes" : "no"}</strong> | ID: <strong>{captureIdDisplay}</strong> | Points: <strong>{pointCount}</strong>
      </p>

      <label className="route-capture-panel__label">
        Server
        <select
          className="route-capture-panel__input"
          value={selectedServerId}
          onChange={(event) => setSelectedServerId(event.target.value)}
        >
          {serverOptions.map((option) => (
            <option key={option.serverId} value={option.serverId}>
              {option.label}
            </option>
          ))}
        </select>
      </label>

      <div className="route-capture-panel__row">
        <label className="route-capture-panel__label route-capture-panel__label--grow">
          Route code
          <input
            className="route-capture-panel__input"
            value={routeCodeInput}
            onChange={(event) => setRouteCodeInput(event.target.value)}
            placeholder="1040"
          />
        </label>
        <label className="route-capture-panel__label route-capture-panel__label--grow">
          Vehicle (optional)
          <input
            className="route-capture-panel__input"
            value={vehicleInput}
            onChange={(event) => setVehicleInput(event.target.value)}
            placeholder="Bus 1000"
          />
        </label>
      </div>

      <label className="route-capture-panel__label">
        Note (optional)
        <input
          className="route-capture-panel__input"
          value={noteInput}
          onChange={(event) => setNoteInput(event.target.value)}
          placeholder="Peak service capture"
        />
      </label>

      <label className="route-capture-panel__label">
        robloxUserId
        <div className="route-capture-panel__row">
          <input
            className="route-capture-panel__input route-capture-panel__label--grow"
            value={robloxUserIdInput}
            onChange={(event) => setRobloxUserIdInput(event.target.value)}
            placeholder="123456789"
          />
          <button
            type="button"
            className="route-capture-panel__btn route-capture-panel__btn--ghost"
            onClick={() => {
              if (selectedPlayerId === null) return;
              setRobloxUserIdInput(String(selectedPlayerId));
            }}
            disabled={selectedPlayerId === null}
          >
            Use selected player
          </button>
        </div>
      </label>

      {selectedPlayerHint ? (
        <p className="route-capture-panel__hint">Selected: {selectedPlayerHint}</p>
      ) : (
        <p className="route-capture-panel__hint">No player selected. Enter robloxUserId manually.</p>
      )}

      <div className="route-capture-panel__button-grid">
        <button
          type="button"
          className="route-capture-panel__btn route-capture-panel__btn--primary"
          onClick={() => void startCapture()}
          disabled={startMutation.isPending}
        >
          Start Capture
        </button>
        <button
          type="button"
          className="route-capture-panel__btn"
          onClick={() => void stopCapture()}
          disabled={!captureIdDisplay || captureIdDisplay === "-" || stopMutation.isPending}
        >
          Stop Capture
        </button>
        <button
          type="button"
          className="route-capture-panel__btn"
          onClick={() => void exportCaptureJson()}
          disabled={!captureIdDisplay || captureIdDisplay === "-" || exportMutation.isPending}
        >
          Export JSON
        </button>
        <button
          type="button"
          className="route-capture-panel__btn"
          onClick={() => void copyCaptureJson()}
          disabled={!captureIdDisplay || captureIdDisplay === "-" || exportMutation.isPending}
        >
          {copied ? "Copied" : "Copy JSON"}
        </button>
      </div>

      <div className="route-capture-panel__button-grid">
        <input
          ref={importFileInputRef}
          type="file"
          accept="application/json,.json"
          onChange={(event) => {
            void handleImportFileChange(event);
          }}
          style={{ display: "none" }}
        />
        <button
          type="button"
          className="route-capture-panel__btn"
          onClick={handleImportJsonClick}
        >
          Import JSON Trail
        </button>
        <button
          type="button"
          className="route-capture-panel__btn"
          onClick={clearImportedTrail}
          disabled={!hasImportedTrail}
        >
          Clear Imported Trail
        </button>
      </div>

      {hasImportedTrail ? (
        <p className="route-capture-panel__hint">
          Imported trail active: {importedTrail?.fileName ?? "json"} ({importedTrailPointCount} points). Other map trails hidden.
        </p>
      ) : null}

      <label className="route-capture-panel__toggle">
        <input
          type="checkbox"
          checked={snapPreviewEnabled}
          onChange={(event) => setSnapPreviewEnabled(event.target.checked)}
        />
        Snap preview line (active capture only)
      </label>

      <div className="route-capture-panel__recent">
        <button
          type="button"
          className="route-capture-panel__btn route-capture-panel__btn--ghost"
          onClick={() => setShowRecent((current) => !current)}
        >
          {showRecent ? "Hide recent captures" : "Show recent captures"}
        </button>
        {showRecent ? (
          <div className="route-capture-panel__recent-list">
            {recentCaptures.length === 0 ? <p className="route-capture-panel__hint">No recent captures.</p> : null}
            {recentCaptures.map((entry) => (
              <button
                key={entry.id}
                type="button"
                className="route-capture-panel__recent-item"
                onClick={() => setActiveCaptureId(entry.id)}
              >
                <span>{entry.routeCode ? `Route ${entry.routeCode}` : "Route unknown"}</span>
                <span>{entry.id}</span>
              </button>
            ))}
          </div>
        ) : null}
      </div>

      {(panelError || captureQuery.error || activeCaptureQuery.error) ? (
        <p className="route-capture-panel__error">
          {panelError ?? captureQuery.error?.message ?? activeCaptureQuery.error?.message}
        </p>
      ) : null}
      {statusBusy ? <p className="route-capture-panel__hint">Working...</p> : null}
    </section>
  );
};

export default RoutePathCapturePanel;
