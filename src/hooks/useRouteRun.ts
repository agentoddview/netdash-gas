import { useQuery } from "@tanstack/react-query";
import { getRouteRun, type RouteRunDetail } from "../api/routeRuns";

export const useRouteRun = (runId: string | null) =>
  useQuery<RouteRunDetail | null, Error>({
    queryKey: ["route-runs", "detail", runId],
    queryFn: () => getRouteRun(runId as string),
    enabled: typeof runId === "string" && runId.length > 0,
    staleTime: 60_000,
  });
