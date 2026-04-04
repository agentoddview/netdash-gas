import { useQuery } from "@tanstack/react-query";
import { getRouteRuns, type RouteRunSummary } from "../api/routeRuns";
import { useGameSlug } from "../GameContext";

export const useRouteRuns = (
  serverId: string | null,
  userId: number | null,
  hours = 24
) => {
  const gameSlug = useGameSlug();
  return useQuery<RouteRunSummary[], Error>({
    queryKey: ["route-runs", "list", gameSlug, serverId, userId, hours],
    queryFn: () => getRouteRuns(serverId as string, userId as number, hours, gameSlug),
    enabled: typeof serverId === "string" && serverId.length > 0 && userId !== null,
    staleTime: 15_000,
    refetchInterval: 30_000,
  });
};
