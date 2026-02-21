import { useQuery } from "@tanstack/react-query";
import { getStopDetails, type StopDetails } from "../api/stops";

export const useStopDetails = (stopName: string | null) => {
  const trimmed = typeof stopName === "string" ? stopName.trim() : "";
  return useQuery<StopDetails | null, Error>({
    queryKey: ["stops", "details", trimmed],
    queryFn: () => getStopDetails(trimmed),
    enabled: trimmed.length > 0,
    staleTime: 30_000,
  });
};

