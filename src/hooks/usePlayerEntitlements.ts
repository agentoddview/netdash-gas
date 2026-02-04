import { useQuery } from "@tanstack/react-query";
import { getPlayerEntitlements, type EntitlementsResponse } from "../api/players";

export const usePlayerEntitlements = (robloxUserId: number) =>
  useQuery<EntitlementsResponse, Error>({
    queryKey: ["players", robloxUserId, "entitlements"],
    queryFn: () => getPlayerEntitlements(robloxUserId),
    enabled: Number.isFinite(robloxUserId) && robloxUserId > 0,
    staleTime: 120_000,
  });
