import { useQuery } from "@tanstack/react-query";
import { getCurrentRouteRun, type RouteRunDetail } from "../api/routeRuns";

export const useCurrentRouteRun = (
  serverId: string | null,
  userId: number | null
) =>
  useQuery<RouteRunDetail | null, Error>({
    queryKey: ["route-runs", "current", serverId, userId],
    queryFn: () => getCurrentRouteRun(serverId as string, userId as number),
    enabled: typeof serverId === "string" && serverId.length > 0 && userId !== null,
    staleTime: 0,
    refetchInterval: 5000,
  });
