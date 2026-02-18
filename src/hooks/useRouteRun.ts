import { useQuery } from "@tanstack/react-query";
import { getRouteRun, type RouteRunDetail } from "../api/routeRuns";

type UseRouteRunOptions = {
  enabled?: boolean;
  refetchIntervalMs?: number | false;
};

export const useRouteRun = (
  runId: string | null,
  options?: UseRouteRunOptions
) =>
  useQuery<RouteRunDetail | null, Error>({
    queryKey: ["route-runs", "detail", runId],
    queryFn: () => getRouteRun(runId as string),
    enabled:
      (options?.enabled ?? true) &&
      typeof runId === "string" &&
      runId.length > 0,
    staleTime: options?.refetchIntervalMs ? 0 : 60_000,
    refetchInterval: options?.refetchIntervalMs ?? false,
  });
