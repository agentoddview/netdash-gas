import { useQuery } from "@tanstack/react-query";
import { useGameSlug } from "../GameContext";

const API_BASE = import.meta.env.VITE_API_BASE_URL ?? import.meta.env.VITE_API_URL;

export type PlayerSession = {
  id: number;
  gameSlug: string;
  serverId: string | null;
  robloxUserId: number;
  username: string | null;
  displayName: string | null;
  joinedAt: number | null;
  leftAt: number | null;
  durationSeconds: number;
  isActive: boolean;
  lastEventAt: number | null;
  lastRole: string | null;
  lastTeam: string | null;
  lastVehicle: string | null;
  lastRouteCode: string | null;
  lastStopCode: string | null;
  lastCash: number | null;
  eventCount: number;
  routeCount: number;
  routeCodes: string[];
};

type SessionsResponse = {
  sessions?: PlayerSession[];
  nextCursor?: string | null;
};

export const usePlayerSessions = (
  robloxUserId: number | null,
  limit = 20,
  cursor: string | null = null
) => {
  const gameSlug = useGameSlug();
  return useQuery<SessionsResponse, Error>({
    queryKey: ["player-sessions", gameSlug, robloxUserId, limit, cursor],
    queryFn: async () => {
      const params = new URLSearchParams({
        game: gameSlug,
        limit: String(limit),
      });
      if (cursor) params.set("cursor", cursor);
      const res = await fetch(
        `${API_BASE}/players/${robloxUserId}/sessions?${params.toString()}`,
        {
          credentials: "include",
        }
      );
      if (!res.ok) {
        const text = await res.text();
        throw new Error(text || `Request failed with status ${res.status}`);
      }
      return (await res.json()) as SessionsResponse;
    },
    enabled: robloxUserId !== null,
    staleTime: 15_000,
  });
};
