import { useCallback, useEffect, useRef, useState } from "react";
import type { GameState } from "../dashboard";
import { useGameSlug } from "../GameContext";

const API_BASE = import.meta.env.VITE_API_BASE_URL ?? import.meta.env.VITE_API_URL;

export function useLivePlayers(pollIntervalMs = 5000): {
  data: GameState | null;
  loading: boolean;
  error: string | null;
} {
  const gameSlug = useGameSlug();
  const [data, setData] = useState<GameState | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const isMounted = useRef(true);

  useEffect(() => {
    return () => {
      isMounted.current = false;
    };
  }, []);

  const fetchPlayers = useCallback(
    async (signal?: AbortSignal) => {
      setError(null);
      try {
        const res = await fetch(`${API_BASE}/dashboard/players?game=${encodeURIComponent(gameSlug)}`, {
          signal,
          cache: "no-store",
          credentials: "include",
        });
        if (!res.ok) {
          throw new Error("Failed to load live players");
        }
        const json = (await res.json()) as GameState;
        const normalized: GameState = {
          ...json,
          servers: (json.servers || []).map((server) => ({
            ...server,
            players: (server.players || []).map((player) => {
              const livePlayer = player as typeof player & {
                currentStop?: string | null;
                nextStop?: string | null;
                orderedStops?: unknown;
                routeStops?: unknown;
                routeStopOrder?: unknown;
                routeStopOrdering?: unknown;
              };
              const orderedRouteStops =
                Array.isArray(player.orderedRouteStops) &&
                player.orderedRouteStops.every((stop) => typeof stop === "string")
                  ? player.orderedRouteStops
                  : Array.isArray(livePlayer.orderedStops) &&
                      livePlayer.orderedStops.every((stop) => typeof stop === "string")
                    ? livePlayer.orderedStops
                    : Array.isArray(livePlayer.routeStops) &&
                        livePlayer.routeStops.every((stop) => typeof stop === "string")
                      ? livePlayer.routeStops
                      : Array.isArray(livePlayer.routeStopOrder) &&
                          livePlayer.routeStopOrder.every((stop) => typeof stop === "string")
                        ? livePlayer.routeStopOrder
                        : Array.isArray(livePlayer.routeStopOrdering) &&
                            livePlayer.routeStopOrdering.every((stop) => typeof stop === "string")
                          ? livePlayer.routeStopOrdering
                          : null;
              return {
                ...player,
                miles: typeof player.miles === "number" ? player.miles : null,
                speed:
                  typeof player.speed === "number"
                    ? player.speed
                    : typeof player.speedMph === "number"
                      ? player.speedMph
                      : null,
                speedMph:
                  typeof player.speedMph === "number"
                    ? player.speedMph
                    : typeof player.speed === "number"
                      ? player.speed
                      : null,
                gameMiles: typeof player.gameMiles === "number" ? player.gameMiles : null,
                vehicle: player.vehicle ?? null,
                bus: player.bus ?? null,
                routeCode: player.routeCode ?? null,
                currentStopCode: player.currentStopCode ?? livePlayer.currentStop ?? null,
                nextStop: player.nextStop ?? livePlayer.nextStop ?? null,
                orderedRouteStops,
                stopsServed: typeof player.stopsServed === "number" ? player.stopsServed : null,
                freedriveEnabled:
                  typeof player.freedriveEnabled === "boolean" ? player.freedriveEnabled : null,
              };
            }),
          })),
        };
        if (signal?.aborted || !isMounted.current) return;
        setData(normalized);
      } catch (err) {
        if (signal?.aborted || !isMounted.current) return;
        setError(err instanceof Error ? err.message : "Failed to load live players");
      } finally {
        if (signal?.aborted || !isMounted.current) return;
        setLoading(false);
      }
    },
    [gameSlug]
  );

  useEffect(() => {
    let activeController: AbortController | null = null;

    const run = async () => {
      activeController?.abort();
      activeController = new AbortController();
      await fetchPlayers(activeController.signal);
    };

    void run();
    const interval = setInterval(run, pollIntervalMs);

    return () => {
      activeController?.abort();
      clearInterval(interval);
    };
  }, [fetchPlayers, pollIntervalMs]);

  return { data, loading, error };
}
