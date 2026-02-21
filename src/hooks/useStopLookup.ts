import { useQuery } from "@tanstack/react-query";
import { getStopLookup, type StopLookupItem } from "../api/stops";

export const useStopLookup = (query: string, selectedKind: "player" | "stop" | null = null) => {
  const trimmed = query.trim();
  return useQuery<StopLookupItem[], Error>({
    queryKey: ["stops", "lookup", selectedKind ?? "none", trimmed],
    queryFn: () => getStopLookup(trimmed),
    enabled: trimmed.length > 0,
    staleTime: 15_000,
  });
};
