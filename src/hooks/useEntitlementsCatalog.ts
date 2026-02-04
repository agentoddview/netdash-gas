import { useQuery } from "@tanstack/react-query";
import { getEntitlementsCatalog, type EntitlementsCatalogResponse } from "../api/players";

export const useEntitlementsCatalog = () =>
  useQuery<EntitlementsCatalogResponse, Error>({
    queryKey: ["entitlements", "catalog"],
    queryFn: () => getEntitlementsCatalog(),
    staleTime: 300_000,
  });
