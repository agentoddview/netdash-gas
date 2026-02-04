const API_BASE =
  import.meta.env.VITE_API_BASE_URL ?? import.meta.env.VITE_API_URL ?? "https://api.netransit.net";

export type CashLogRow = {
  ts: number;
  cash: number;
  source: "join" | "interval" | "purchase";
  serverId?: string | null;
};

export type EntitlementItem = {
  key: string;
  owned: boolean;
  access: boolean;
  firstSeenAt: number;
  lastChangedAt: number;
  updatedAt: number;
  lastSource: string;
  lastServerId?: string | null;
  busKey?: string;
};

export type EntitlementsResponse = {
  robloxUserId: number;
  buses: EntitlementItem[];
  wraps: EntitlementItem[];
};

export type EntitlementsCatalogResponse = {
  buses: {
    key: string;
    name?: string;
    wraps?: { key: string; name?: string; busKey?: string }[];
  }[];
};

const fetchJson = async <T>(url: string): Promise<T> => {
  const res = await fetch(url, {
    credentials: "include",
    cache: "no-store",
    headers: { "cache-control": "no-store", pragma: "no-cache" },
  });
  if (res.status === 304) {
    const cacheBuster = url.includes("?") ? "&" : "?";
    const retryUrl = `${url}${cacheBuster}_ts=${Date.now()}`;
    const retry = await fetch(retryUrl, {
      credentials: "include",
      cache: "no-store",
      headers: { "cache-control": "no-store", pragma: "no-cache" },
    });
    if (!retry.ok) {
      const text = await retry.text();
      throw new Error(text || `Request failed with status ${retry.status}`);
    }
    const retryText = await retry.text();
    if (!retryText) {
      throw new Error("Empty response");
    }
    try {
      return JSON.parse(retryText) as T;
    } catch {
      throw new Error("Invalid JSON response");
    }
  }
  if (!res.ok) {
    const text = await res.text();
    throw new Error(text || `Request failed with status ${res.status}`);
  }
  const text = await res.text();
  if (!text) {
    throw new Error("Empty response");
  }
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new Error("Invalid JSON response");
  }
};

const normalizeCashLog = (data: unknown): CashLogRow[] => {
  if (Array.isArray(data)) return data as CashLogRow[];
  if (data && typeof data === "object") {
    const rows = (data as { rows?: unknown }).rows;
    if (Array.isArray(rows)) return rows as CashLogRow[];
  }
  return [];
};

const normalizeEntitlements = (
  data: unknown,
  robloxUserId: number
): EntitlementsResponse => {
  if (data && typeof data === "object") {
    const value = data as Partial<EntitlementsResponse>;
    return {
      robloxUserId: value.robloxUserId ?? robloxUserId,
      buses: Array.isArray(value.buses) ? (value.buses as EntitlementItem[]) : [],
      wraps: Array.isArray(value.wraps) ? (value.wraps as EntitlementItem[]) : [],
    };
  }
  return { robloxUserId, buses: [], wraps: [] };
};

export const getPlayerCashLog = async (
  robloxUserId: number,
  limit = 200
): Promise<CashLogRow[]> => {
  const params = new URLSearchParams();
  if (typeof limit === "number") params.set("limit", String(limit));
  const query = params.toString();
  const url = `${API_BASE}/players/${robloxUserId}/cash-log${query ? `?${query}` : ""}`;
  const data = await fetchJson<unknown>(url);
  return normalizeCashLog(data);
};

export const getPlayerEntitlements = async (
  robloxUserId: number
): Promise<EntitlementsResponse> => {
  const url = `${API_BASE}/players/${robloxUserId}/entitlements`;
  const data = await fetchJson<unknown>(url);
  return normalizeEntitlements(data, robloxUserId);
};

export const getEntitlementsCatalog = async (): Promise<EntitlementsCatalogResponse> => {
  const url = `${API_BASE}/entitlements/catalog`;
  const data = await fetchJson<unknown>(url);
  if (data && typeof data === "object") {
    const value = data as EntitlementsCatalogResponse;
    return { buses: Array.isArray(value.buses) ? value.buses : [] };
  }
  return { buses: [] };
};
