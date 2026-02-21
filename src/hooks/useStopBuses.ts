import { useQuery } from "@tanstack/react-query";
import { getStopBuses, type StopBusInfo } from "../api/stops";

export const useStopBuses = (stopName: string | null, serverId: string | null) => {
  const trimmedStopName = typeof stopName === "string" ? stopName.trim() : "";
  const trimmedServerId = typeof serverId === "string" ? serverId.trim() : "";
  return useQuery<StopBusInfo[], Error>({
    queryKey: ["stops", "buses", trimmedStopName, trimmedServerId],
    queryFn: () => getStopBuses(trimmedStopName, trimmedServerId),
    enabled: trimmedStopName.length > 0 && trimmedServerId.length > 0,
    staleTime: 10_000,
    refetchInterval: 15_000,
  });
};

