import { useEffect, useRef, useState } from "react";

const API_BASE =
  import.meta.env.VITE_API_BASE_URL ?? import.meta.env.VITE_API_URL ?? "https://api.netransit.net";
const POLL_INTERVAL_MS = 3000;
const MAX_SEGMENTS = 3000;

export type PlayerTrackProperties = {
  speedMph: number | null;
  ts: number;
};

export type PlayerTrackFeatureCollection = GeoJSON.FeatureCollection<
  GeoJSON.LineString,
  PlayerTrackProperties
>;

const EMPTY_FEATURES: PlayerTrackFeatureCollection = {
  type: "FeatureCollection",
  features: [],
};

type ParsedTrack = {
  features: GeoJSON.Feature<GeoJSON.LineString, PlayerTrackProperties>[];
  lastTs: number | null;
};

const asFiniteNumber = (value: unknown): number | null => {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string") {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
};

const asCoordinate = (value: unknown): [number, number] | null => {
  if (Array.isArray(value) && value.length >= 2) {
    const x = asFiniteNumber(value[0]);
    const y = asFiniteNumber(value[1]);
    if (x !== null && y !== null) return [x, y];
    return null;
  }
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    const mapX = asFiniteNumber(record.mapX ?? record.x);
    const mapY = asFiniteNumber(record.mapY ?? record.y);
    if (mapX !== null && mapY !== null) return [mapX, mapY];
  }
  return null;
};

const asLineStringCoords = (value: unknown): [number, number][] => {
  if (!Array.isArray(value)) return [];
  return value
    .map(asCoordinate)
    .filter((coord): coord is [number, number] => Array.isArray(coord));
};

const parseTrackPayload = (payload: unknown): ParsedTrack => {
  const rows: unknown[] = Array.isArray(payload)
    ? payload
    : payload && typeof payload === "object" && Array.isArray((payload as { segments?: unknown[] }).segments)
      ? ((payload as { segments: unknown[] }).segments ?? [])
      : payload && typeof payload === "object" && Array.isArray((payload as { features?: unknown[] }).features)
        ? ((payload as { features: unknown[] }).features ?? [])
        : [];

  const features: GeoJSON.Feature<GeoJSON.LineString, PlayerTrackProperties>[] = [];
  let lastTs: number | null = null;

  for (const row of rows) {
    if (!row || typeof row !== "object") continue;
    const rec = row as Record<string, unknown>;
    const properties =
      rec.properties && typeof rec.properties === "object"
        ? (rec.properties as Record<string, unknown>)
        : undefined;
    const geometry =
      rec.geometry && typeof rec.geometry === "object"
        ? (rec.geometry as Record<string, unknown>)
        : undefined;

    const coords = asLineStringCoords(
      geometry?.type === "LineString"
        ? geometry.coordinates
        : rec.coordinates ?? rec.points ?? rec.path ?? rec.mapPoints
    );
    if (coords.length < 2) continue;

    const ts = asFiniteNumber(rec.ts ?? rec.timestamp ?? properties?.ts ?? properties?.timestamp);
    if (ts === null) continue;

    const speedRaw = asFiniteNumber(rec.speedMph ?? rec.speed ?? properties?.speedMph ?? properties?.speed);
    const speedMph = speedRaw === null ? null : speedRaw;

    features.push({
      type: "Feature",
      geometry: { type: "LineString", coordinates: coords },
      properties: { ts, speedMph },
    });

    if (lastTs === null || ts > lastTs) {
      lastTs = ts;
    }
  }

  return { features, lastTs };
};

const toFeatureKey = (feature: GeoJSON.Feature<GeoJSON.LineString, PlayerTrackProperties>) => {
  const coords = feature.geometry.coordinates;
  const first = coords[0];
  const last = coords[coords.length - 1];
  return `${feature.properties.ts}:${coords.length}:${first?.[0]}:${first?.[1]}:${last?.[0]}:${last?.[1]}`;
};

const mergeFeatures = (
  prev: GeoJSON.Feature<GeoJSON.LineString, PlayerTrackProperties>[],
  next: GeoJSON.Feature<GeoJSON.LineString, PlayerTrackProperties>[]
) => {
  if (prev.length === 0) {
    return next.length > MAX_SEGMENTS ? next.slice(next.length - MAX_SEGMENTS) : next;
  }

  const seen = new Set(prev.map(toFeatureKey));
  const merged = [...prev];
  for (const feature of next) {
    const key = toFeatureKey(feature);
    if (seen.has(key)) continue;
    seen.add(key);
    merged.push(feature);
  }

  return merged.length > MAX_SEGMENTS ? merged.slice(merged.length - MAX_SEGMENTS) : merged;
};

export function usePlayerTrack(
  serverId: string | null,
  userId: number | null,
  minutes = 15
): {
  features: PlayerTrackFeatureCollection;
  loading: boolean;
  error: string | null;
} {
  const [features, setFeatures] = useState<PlayerTrackFeatureCollection>(EMPTY_FEATURES);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const lastTsRef = useRef<number | null>(null);

  useEffect(() => {
    if (!serverId || userId === null) {
      setFeatures(EMPTY_FEATURES);
      setLoading(false);
      setError(null);
      lastTsRef.current = null;
      return;
    }

    let cancelled = false;
    let intervalId: number | null = null;
    let activeController: AbortController | null = null;
    let inFlight = false;

    setFeatures(EMPTY_FEATURES);
    setLoading(true);
    setError(null);
    lastTsRef.current = null;

    const poll = async () => {
      if (cancelled || inFlight) return;
      inFlight = true;
      const controller = new AbortController();
      activeController = controller;
      const since = lastTsRef.current;
      const params = new URLSearchParams({
        serverId,
        minutes: String(minutes),
      });
      if (since !== null) {
        params.set("since", String(since));
      }

      try {
        const res = await fetch(`${API_BASE}/players/${userId}/track?${params.toString()}`, {
          credentials: "include",
          cache: "no-store",
          signal: controller.signal,
        });
        if (!res.ok) {
          const text = await res.text();
          throw new Error(text || `Failed to load player track (${res.status})`);
        }

        const parsed = parseTrackPayload(await res.json());
        if (cancelled || controller.signal.aborted) return;

        setFeatures((prev) => {
          const nextFeatures =
            since === null ? parsed.features : mergeFeatures(prev.features, parsed.features);
          return { type: "FeatureCollection", features: nextFeatures };
        });

        if (parsed.lastTs !== null) {
          lastTsRef.current =
            lastTsRef.current === null ? parsed.lastTs : Math.max(lastTsRef.current, parsed.lastTs);
        }

        setError(null);
      } catch (err) {
        if (cancelled || controller.signal.aborted) return;
        setError(err instanceof Error ? err.message : "Failed to load player track");
      } finally {
        if (!cancelled && !controller.signal.aborted) {
          setLoading(false);
        }
        if (activeController === controller) {
          activeController = null;
        }
        inFlight = false;
      }
    };

    void poll();
    intervalId = window.setInterval(() => {
      void poll();
    }, POLL_INTERVAL_MS);

    return () => {
      cancelled = true;
      if (intervalId !== null) {
        window.clearInterval(intervalId);
      }
      activeController?.abort();
    };
  }, [minutes, serverId, userId]);

  return { features, loading, error };
}

