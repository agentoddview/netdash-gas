import { useQuery } from "@tanstack/react-query";
import { getStopDetails, type StopDetails } from "../api/stops";

export const useStopDetails = (stopName: string | null, selectedKind: "player" | "stop" | null = null) => {
  const trimmed = typeof stopName === "string" ? stopName.trim() : "";
  const isStopSelected = selectedKind === "stop";
  return useQuery<StopDetails | null, Error>({
    queryKey: ["stops", "details", selectedKind ?? "none", trimmed],
    queryFn: () => getStopDetails(trimmed),
    enabled: isStopSelected && trimmed.length > 0,
    staleTime: 30_000,
  });
};
