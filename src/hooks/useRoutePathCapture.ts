import { useMutation, useQuery } from "@tanstack/react-query";
import {
  exportRoutePathCapture,
  getActiveRoutePathCapture,
  getRoutePathCapture,
  type RoutePathCaptureExport,
  type RoutePathCaptureRecord,
  startRoutePathCapture,
  stopRoutePathCapture,
  type RoutePathCaptureStartInput,
} from "../api/routePathCapture";

type CaptureQueryOptions = {
  enabled?: boolean;
  pollMs?: number | false;
};

export const useActiveRoutePathCapture = (
  serverId: string | null,
  options?: CaptureQueryOptions
) => {
  const trimmedServerId = typeof serverId === "string" ? serverId.trim() : "";
  const enabled = options?.enabled ?? true;
  return useQuery<RoutePathCaptureRecord | null, Error>({
    queryKey: ["admin", "route-path-capture", "active", trimmedServerId || "none"],
    queryFn: () => getActiveRoutePathCapture(trimmedServerId || null),
    enabled,
    staleTime: 2_000,
    refetchInterval: enabled && options?.pollMs !== false ? (options?.pollMs ?? 10_000) : false,
    retry: false,
  });
};

export const useRoutePathCapture = (
  captureId: string | null,
  options?: CaptureQueryOptions
) => {
  const trimmedCaptureId = typeof captureId === "string" ? captureId.trim() : "";
  const enabled = (options?.enabled ?? true) && trimmedCaptureId.length > 0;
  return useQuery<RoutePathCaptureRecord | null, Error>({
    queryKey: ["admin", "route-path-capture", "detail", trimmedCaptureId || "none"],
    queryFn: () => getRoutePathCapture(trimmedCaptureId),
    enabled,
    staleTime: 1_000,
    refetchInterval: enabled && options?.pollMs !== false ? (options?.pollMs ?? 2_000) : false,
    retry: false,
  });
};

export const useStartRoutePathCaptureMutation = () =>
  useMutation<RoutePathCaptureRecord, Error, RoutePathCaptureStartInput>({
    mutationFn: (payload) => startRoutePathCapture(payload),
  });

export const useStopRoutePathCaptureMutation = () =>
  useMutation<RoutePathCaptureRecord | null, Error, string>({
    mutationFn: (captureId) => stopRoutePathCapture(captureId),
  });

export const useExportRoutePathCaptureMutation = () =>
  useMutation<RoutePathCaptureExport, Error, string>({
    mutationFn: (captureId) => exportRoutePathCapture(captureId),
  });
