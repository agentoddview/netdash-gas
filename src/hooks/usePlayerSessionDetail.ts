import { useQuery } from "@tanstack/react-query";
import { useGameSlug } from "../GameContext";
import type { PlayerSession } from "./usePlayerSessions";
import {
  parseRouteRunLike,
  type RouteRunSummary,
} from "../api/routeRuns";

const API_BASE = import.meta.env.VITE_API_BASE_URL ?? import.meta.env.VITE_API_URL;

export type PlayerEvent = {
  id: number;
  gameSlug: string;
  serverId: string | null;
  robloxUserId: number;
  playerId: number | null;
  sessionId: number | null;
  username: string | null;
  displayName: string | null;
  ts: number;
  type: string | null;
  category: string;
  value: number | null;
  payload: Record<string, unknown> | null;
};

type SessionDetailResponse = {
  session: PlayerSession | null;
  events: PlayerEvent[];
  routeRuns: RouteRunSummary[];
};

const normalizeRouteRuns = (value: unknown): RouteRunSummary[] => {
  if (!Array.isArray(value)) return [];
  return value
    .map((entry) => parseRouteRunLike(entry))
    .filter((run): run is NonNullable<ReturnType<typeof parseRouteRunLike>> => run !== null)
    .map((run) => ({
      id: run.id,
      game_slug: run.game_slug ?? null,
      session_id: run.session_id ?? null,
      route_code: run.route_code,
      vehicle: run.vehicle,
      started_at: run.started_at,
      ended_at: run.ended_at,
      duration_s: run.duration_s,
      point_count: run.point_count,
    }));
};

export const usePlayerSessionDetail = (
  robloxUserId: number | null,
  sessionId: number | null
) => {
  const gameSlug = useGameSlug();
  return useQuery<SessionDetailResponse, Error>({
    queryKey: ["player-session-detail", gameSlug, robloxUserId, sessionId],
    queryFn: async () => {
      const params = new URLSearchParams({ game: gameSlug });
      const res = await fetch(
        `${API_BASE}/players/${robloxUserId}/sessions/${sessionId}?${params.toString()}`,
        {
          credentials: "include",
        }
      );
      if (!res.ok) {
        const text = await res.text();
        throw new Error(text || `Request failed with status ${res.status}`);
      }
      const json = (await res.json()) as SessionDetailResponse & {
        routeRuns?: unknown;
      };
      return {
        ...json,
        routeRuns: normalizeRouteRuns(json.routeRuns),
      };
    },
    enabled: robloxUserId !== null && sessionId !== null,
    staleTime: 15_000,
  });
};
