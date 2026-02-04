import { useQuery } from "@tanstack/react-query";
import { getPlayerCashLog, type CashLogRow } from "../api/players";

export const usePlayerCashLog = (robloxUserId: number, limit = 500) =>
  useQuery<CashLogRow[], Error>({
    queryKey: ["players", robloxUserId, "cash-log", limit],
    queryFn: () => getPlayerCashLog(robloxUserId, limit),
    enabled: Number.isFinite(robloxUserId) && robloxUserId > 0,
    staleTime: 45_000,
  });
