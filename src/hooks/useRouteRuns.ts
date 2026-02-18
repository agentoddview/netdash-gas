import { useQuery } from "@tanstack/react-query";
import { getRouteRuns, type RouteRunSummary } from "../api/routeRuns";

export const useRouteRuns = (
  serverId: string | null,
  userId: number | null,
  hours = 24
) =>
  useQuery<RouteRunSummary[], Error>({
    queryKey: ["route-runs", "list", serverId, userId, hours],
    queryFn: () => getRouteRuns(serverId as string, userId as number, hours),
    enabled: typeof serverId === "string" && serverId.length > 0 && userId !== null,
    staleTime: 15_000,
    refetchInterval: 30_000,
  });
