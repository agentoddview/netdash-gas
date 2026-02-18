import { useEffect, useLayoutEffect, useRef, useState } from "react";

const API_BASE =
  import.meta.env.VITE_API_BASE_URL ?? import.meta.env.VITE_API_URL ?? "https://api.netransit.net";
const POLL_INTERVAL_MS = 3000;
const MAX_POINTS = 5000;
const NORMALIZED_EPSILON = 0.001;
const MAP_UNITS_EPSILON = 0.5;

type ParsedTrack = {
  points: PlayerTrackPoint[];
  lastTs: number | null;
};

export type PlayerTrackPoint = {
  mapX: number;
  mapY: number;
  speedMph: number | null;
  ts: number;
};

const EMPTY_POINTS: PlayerTrackPoint[] = [];

const asFiniteNumber = (value: unknown): number | null => {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string") {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
};

const asPoint = (
  value: unknown,
  fallbackTs: number | null,
  fallbackSpeed: number | null
): PlayerTrackPoint | null => {
  if (Array.isArray(value) && value.length >= 2) {
    const mapX = asFiniteNumber(value[0]);
    const mapY = asFiniteNumber(value[1]);
    const ts = fallbackTs ?? asFiniteNumber(value[2]);
    if (mapX === null || mapY === null || ts === null) return null;
    return { mapX, mapY, ts, speedMph: fallbackSpeed };
  }

  if (!value || typeof value !== "object") return null;
  const rec = value as Record<string, unknown>;
  const mapX = asFiniteNumber(rec.mapX ?? rec.x);
  const mapY = asFiniteNumber(rec.mapY ?? rec.y);
  const ts =
    asFiniteNumber(rec.ts ?? rec.timestamp ?? rec.t) ??
    fallbackTs;
  const speed =
    asFiniteNumber(rec.speedMph ?? rec.speed) ??
    fallbackSpeed;

  if (mapX === null || mapY === null || ts === null) return null;
  return { mapX, mapY, ts, speedMph: speed ?? null };
};

const collectPointsFromList = (
  value: unknown,
  fallbackTs: number | null,
  fallbackSpeed: number | null
): PlayerTrackPoint[] => {
  if (!Array.isArray(value)) return [];
  if (value.length >= 2 && asFiniteNumber(value[0]) !== null && asFiniteNumber(value[1]) !== null) {
    const point = asPoint(value, fallbackTs, fallbackSpeed);
    return point ? [point] : [];
  }
  const points: PlayerTrackPoint[] = [];
  for (const item of value) {
    const point = asPoint(item, fallbackTs, fallbackSpeed);
    if (point) {
      points.push(point);
      continue;
    }
    if (Array.isArray(item)) {
      points.push(...collectPointsFromList(item, fallbackTs, fallbackSpeed));
    }
  }
  return points;
};

const parseTrackPayload = (payload: unknown): ParsedTrack => {
  const rows: unknown[] = Array.isArray(payload)
    ? payload
    : payload && typeof payload === "object" && Array.isArray((payload as { segments?: unknown[] }).segments)
      ? ((payload as { segments: unknown[] }).segments ?? [])
      : payload && typeof payload === "object" && Array.isArray((payload as { features?: unknown[] }).features)
        ? ((payload as { features: unknown[] }).features ?? [])
        : payload && typeof payload === "object" && Array.isArray((payload as { points?: unknown[] }).points)
          ? ((payload as { points: unknown[] }).points ?? [])
          : [];

  const points: PlayerTrackPoint[] = [];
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

    const rowTs = asFiniteNumber(rec.ts ?? rec.timestamp ?? properties?.ts ?? properties?.timestamp);
    const rowSpeed = asFiniteNumber(rec.speedMph ?? rec.speed ?? properties?.speedMph ?? properties?.speed);

    const direct = asPoint(rec, rowTs, rowSpeed);
    if (direct) points.push(direct);

    const coordSources: unknown[] = [
      rec.points,
      rec.path,
      rec.mapPoints,
      rec.coordinates,
      geometry?.coordinates,
    ];

    for (const source of coordSources) {
      points.push(...collectPointsFromList(source, rowTs, rowSpeed));
    }
  }

  for (const point of points) {
    if (lastTs === null || point.ts > lastTs) {
      lastTs = point.ts;
    }
  }

  return { points, lastTs };
};

const dist2 = (a: PlayerTrackPoint, b: PlayerTrackPoint) => {
  const dx = a.mapX - b.mapX;
  const dy = a.mapY - b.mapY;
  return dx * dx + dy * dy;
};

const isNormalized = (points: PlayerTrackPoint[]) => {
  if (points.length === 0) return false;
  return points.every(
    (point) =>
      point.mapX >= -0.1 &&
      point.mapX <= 1.1 &&
      point.mapY >= -0.1 &&
      point.mapY <= 1.1
  );
};

type NormalizeResult = {
  points: PlayerTrackPoint[];
  mergedCount: number;
  dedupedCount: number;
  epsilon: number;
  normalized: boolean;
};

const normalizePoints = (input: PlayerTrackPoint[]): NormalizeResult => {
  if (input.length === 0) {
    return {
      points: EMPTY_POINTS,
      mergedCount: 0,
      dedupedCount: 0,
      epsilon: MAP_UNITS_EPSILON,
      normalized: false,
    };
  }

  const byTs = new Map<number, PlayerTrackPoint>();
  for (const point of input) {
    byTs.set(point.ts, point);
  }

  const sorted = Array.from(byTs.values()).sort((a, b) => a.ts - b.ts);
  const normalized = isNormalized(sorted);
  const epsilon = normalized ? NORMALIZED_EPSILON : MAP_UNITS_EPSILON;
  const epsilon2 = epsilon * epsilon;
  const deduped: PlayerTrackPoint[] = [];
  for (const point of sorted) {
    const prev = deduped[deduped.length - 1];
    if (prev && dist2(prev, point) < epsilon2) {
      continue;
    }
    deduped.push(point);
  }

  const points = deduped.length > MAX_POINTS ? deduped.slice(deduped.length - MAX_POINTS) : deduped;
  return {
    points,
    mergedCount: sorted.length,
    dedupedCount: points.length,
    epsilon,
    normalized,
  };
};

const mergePoints = (prev: PlayerTrackPoint[], next: PlayerTrackPoint[]): NormalizeResult => {
  if (prev.length === 0) return normalizePoints(next);
  if (next.length === 0) return normalizePoints(prev);
  return normalizePoints([...prev, ...next]);
};

const logDedupeStats = (stats: {
  fetchedCount: number;
  mergedCount: number;
  dedupedCount: number;
  epsilon: number;
  normalized: boolean;
}) => {
  if (!import.meta.env.DEV) return;
  console.debug(
    `[track] fetched=${stats.fetchedCount} merged=${stats.mergedCount} deduped=${stats.dedupedCount} epsilon=${stats.epsilon} normalized=${stats.normalized}`
  );
};

export function usePlayerTrack(
  serverId: string | null,
  userId: number | null,
  minutes = 15,
  selectionToken = 0
): {
  points: PlayerTrackPoint[];
  loading: boolean;
  error: string | null;
  activeKey: string | null;
  requestToken: number;
} {
  const activeKey = serverId && userId !== null ? `${serverId}:${userId}` : null;
  const [points, setPoints] = useState<PlayerTrackPoint[]>(EMPTY_POINTS);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const lastTsRef = useRef<number | null>(null);
  const latestTokenRef = useRef(selectionToken);

  const summarizeTs = (input: PlayerTrackPoint[]) => {
    let minTs: number | null = null;
    let maxTs: number | null = null;
    for (const point of input) {
      if (minTs === null || point.ts < minTs) minTs = point.ts;
      if (maxTs === null || point.ts > maxTs) maxTs = point.ts;
    }
    return { minTs, maxTs };
  };

  useLayoutEffect(() => {
    latestTokenRef.current = selectionToken;
    setPoints(EMPTY_POINTS);
    setLoading(true);
    setError(null);
    lastTsRef.current = null;
  }, [activeKey, minutes, selectionToken]);

  useEffect(() => {
    if (!serverId || userId === null) {
      setLoading(false);
      return;
    }

    let cancelled = false;
    let intervalId: number | null = null;
    let activeController: AbortController | null = null;
    let inFlight = false;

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
      const requestToken = selectionToken;
      const url = `${API_BASE}/players/${userId}/track?${params.toString()}`;
      if (import.meta.env.DEV) {
        console.debug("[trail] track request", {
          token: requestToken,
          key: activeKey,
          url,
        });
      }

      try {
        const res = await fetch(url, {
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
        if (requestToken !== latestTokenRef.current) {
          if (import.meta.env.DEV) {
            console.debug("[trail] stale track response ignored", {
              token: requestToken,
              active: latestTokenRef.current,
              key: activeKey,
            });
          }
          return;
        }
        if (import.meta.env.DEV) {
          const { minTs, maxTs } = summarizeTs(parsed.points);
          console.debug("[trail] track response", {
            token: requestToken,
            key: activeKey,
            points: parsed.points.length,
            minTs,
            maxTs,
          });
        }

        setPoints((prev) => {
          if (since === null) {
            const normalized = normalizePoints(parsed.points);
            logDedupeStats({
              fetchedCount: parsed.points.length,
              mergedCount: normalized.mergedCount,
              dedupedCount: normalized.dedupedCount,
              epsilon: normalized.epsilon,
              normalized: normalized.normalized,
            });
            return normalized.points;
          }
          const merged = mergePoints(prev, parsed.points);
          logDedupeStats({
            fetchedCount: parsed.points.length,
            mergedCount: merged.mergedCount,
            dedupedCount: merged.dedupedCount,
            epsilon: merged.epsilon,
            normalized: merged.normalized,
          });
          return merged.points;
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
  }, [activeKey, minutes, selectionToken, serverId, userId]);

  return { points, loading, error, activeKey, requestToken: selectionToken };
}
