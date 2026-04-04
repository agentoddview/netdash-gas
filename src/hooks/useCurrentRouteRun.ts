import { useQuery } from "@tanstack/react-query";
import { getCurrentRouteRun, type RouteRunDetail } from "../api/routeRuns";
import { useGameSlug } from "../GameContext";

export const useCurrentRouteRun = (
  serverId: string | null,
  userId: number | null
) => {
  const gameSlug = useGameSlug();
  return useQuery<RouteRunDetail | null, Error>({
    queryKey: ["route-runs", "current", gameSlug, serverId, userId],
    queryFn: () => getCurrentRouteRun(serverId as string, userId as number, gameSlug),
    enabled: typeof serverId === "string" && serverId.length > 0 && userId !== null,
    staleTime: 0,
    refetchInterval: 3000,
  });
};
