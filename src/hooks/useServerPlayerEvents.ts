import { useCallback, useEffect, useRef, useState } from "react";
import { useGameSlug } from "../GameContext";
import type { PlayerEvent } from "./usePlayerSessionDetail";

const API_BASE = import.meta.env.VITE_API_BASE_URL ?? import.meta.env.VITE_API_URL;

type ServerPlayerEventsResponse = {
  nextAfterId?: number;
  events?: PlayerEvent[];
};

type CachedFeedState = {
  afterId: number;
  anchored: boolean;
  events: PlayerEvent[];
};

const feedCache = new Map<string, CachedFeedState>();

export const useServerPlayerEvents = (
  serverId: string | null,
  enabled = true,
  pollIntervalMs = 3000
) => {
  const gameSlug = useGameSlug();
  const cacheKey = serverId ? `${gameSlug}:${serverId}` : null;
  const cachedState = cacheKey ? feedCache.get(cacheKey) : null;
  const [events, setEvents] = useState<PlayerEvent[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const afterIdRef = useRef(cachedState?.afterId ?? 0);
  const anchoredToLatestRef = useRef(cachedState?.anchored ?? false);

  useEffect(() => {
    if (!cacheKey) return;
    const existing = feedCache.get(cacheKey);
    afterIdRef.current = existing?.afterId ?? 0;
    anchoredToLatestRef.current = existing?.anchored ?? false;
    setEvents(existing?.events ?? []);
    setError(null);
  }, [cacheKey]);

  useEffect(() => {
    if (!cacheKey) {
      afterIdRef.current = 0;
      anchoredToLatestRef.current = false;
      setEvents([]);
      setError(null);
    }
  }, [cacheKey]);

  useEffect(() => {
    if (!cacheKey) return;
    feedCache.set(cacheKey, {
      afterId: afterIdRef.current,
      anchored: anchoredToLatestRef.current,
      events,
    });
  }, [cacheKey, events]);

  const anchorToLatest = useCallback(
    async (signal?: AbortSignal) => {
      if (!enabled || !serverId || anchoredToLatestRef.current) return;
      const params = new URLSearchParams({
        game: gameSlug,
        afterId: String(afterIdRef.current),
        limit: "1",
        seedLatest: "1",
      });
      const res = await fetch(
        `${API_BASE}/servers/${encodeURIComponent(
          serverId
        )}/player-events?${params.toString()}`,
        {
          signal,
          credentials: "include",
          cache: "no-store",
        }
      );
      if (!res.ok) {
        const text = await res.text();
        throw new Error(text || `Request failed with status ${res.status}`);
      }
      const json = (await res.json()) as ServerPlayerEventsResponse;
      if (signal?.aborted) return;
      if (typeof json.nextAfterId === "number" && Number.isFinite(json.nextAfterId)) {
        afterIdRef.current = json.nextAfterId;
      }
      anchoredToLatestRef.current = true;
      if (cacheKey) {
        feedCache.set(cacheKey, {
          afterId: afterIdRef.current,
          anchored: true,
          events,
        });
      }
    },
    [cacheKey, enabled, events, gameSlug, serverId]
  );

  const fetchEvents = useCallback(
    async (signal?: AbortSignal) => {
      if (!enabled || !serverId) return;
      setLoading((current) => current || afterIdRef.current === 0);
      setError(null);
      try {
        const params = new URLSearchParams({
          game: gameSlug,
          afterId: String(afterIdRef.current),
          limit: "50",
        });
        const res = await fetch(
          `${API_BASE}/servers/${encodeURIComponent(
            serverId
          )}/player-events?${params.toString()}`,
          {
            signal,
            credentials: "include",
            cache: "no-store",
          }
        );
        if (!res.ok) {
          const text = await res.text();
          throw new Error(text || `Request failed with status ${res.status}`);
        }
        const json = (await res.json()) as ServerPlayerEventsResponse;
        if (signal?.aborted) return;
        const nextEvents = Array.isArray(json.events) ? json.events : [];
        setEvents((current) => {
          if (nextEvents.length === 0) return current;
          const existingIds = new Set(current.map((event) => event.id));
          const merged = [
            ...current,
            ...nextEvents.filter((event) => !existingIds.has(event.id)),
          ];
          return merged.slice(-80);
        });
        if (typeof json.nextAfterId === "number" && Number.isFinite(json.nextAfterId)) {
          afterIdRef.current = json.nextAfterId;
        }
      } catch (err) {
        if (signal?.aborted) return;
        setError(err instanceof Error ? err.message : "Failed to load events");
      } finally {
        if (signal?.aborted) return;
        setLoading(false);
      }
    },
    [enabled, gameSlug, serverId]
  );

  useEffect(() => {
    if (!enabled || !serverId) return;
    let controller: AbortController | null = null;
    const run = async () => {
      controller?.abort();
      controller = new AbortController();
      try {
        if (!anchoredToLatestRef.current) {
          await anchorToLatest(controller.signal);
          if (controller.signal.aborted) return;
        }
        await fetchEvents(controller.signal);
      } catch (err) {
        if (controller.signal.aborted) return;
        setError(err instanceof Error ? err.message : "Failed to load events");
      }
    };
    void run();
    const interval = window.setInterval(run, pollIntervalMs);
    return () => {
      controller?.abort();
      window.clearInterval(interval);
    };
  }, [anchorToLatest, enabled, fetchEvents, pollIntervalMs, serverId]);

  return {
    events,
    loading,
    error,
  };
};
