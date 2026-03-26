const API_BASE =
  import.meta.env.VITE_API_BASE_URL ?? import.meta.env.VITE_API_URL ?? "https://api.netransit.net";

async function staffFetch<T>(path: string, options?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}/staff/api/v1${path}`, {
    ...options,
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      ...options?.headers,
    },
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({ error: "unknown" }));
    throw new Error(body.error || `Staff API error ${res.status}`);
  }
  return res.json() as Promise<T>;
}

// --- Types ---

export type ActiveShift = {
  discordUserId: string;
  discordDisplayName: string;
  discordAvatarUrl: string | null;
  startedAt: string;
  durationSeconds: number;
  manual: boolean;
};

export type ActiveShiftsResponse = {
  shifts: ActiveShift[];
};

export type LeaderboardEntry = {
  discordUserId: string;
  discordDisplayName: string;
  discordAvatarUrl: string | null;
  totalSeconds: number;
  hostedShifts: number;
  quotaStatus: "pass" | "warn" | "fail";
  roleLevel: number;
  roleLabel: string;
};

export type LeaderboardResponse = {
  entries: LeaderboardEntry[];
};

export type ShiftActionResponse = {
  ok: boolean;
  startedAt?: string;
  durationSeconds?: number;
  error?: string;
};

export type Moderation = {
  caseId: number;
  moderatorDiscordId: string;
  moderatorName: string;
  targetRobloxId: string;
  targetUsername: string;
  targetAvatarUrl: string | null;
  targetProfileUrl: string | null;
  punishment: string;
  reason: string;
  createdAt: string;
};

export type ModerationsResponse = {
  moderations: Moderation[];
  total: number;
};

export type CreateModerationResponse = {
  ok: boolean;
  caseId?: number;
  targetRobloxId?: string;
  targetUsername?: string;
  targetAvatarUrl?: string;
  error?: string;
};

export type LOA = {
  id: number;
  discordUserId: string;
  discordDisplayName: string;
  discordAvatarUrl: string | null;
  roleLevel: number;
  roleLabel: string;
  reason: string;
  startDate: string;
  endDate: string;
  status: "pending" | "approved" | "denied" | "ended";
};

export type LOAsResponse = {
  loas: LOA[];
};

export type Strike = {
  strikeNumber: number;
  reason: string;
  issuedBy: string;
  createdAt: string;
};

export type StrikeUser = {
  discordDisplayName: string;
  discordAvatarUrl: string | null;
  totalStrikes: number;
  strikes: Strike[];
};

export type StrikeSupervisor = {
  discordUserId: string;
  discordDisplayName: string;
  discordAvatarUrl: string | null;
  totalStrikes: number;
};

export type StrikesResponse = {
  strikes: Record<string, StrikeUser>;
  supervisors: StrikeSupervisor[];
};

export type ModStats = {
  totalModerations: number;
  moderatedIndividuals: number;
  shiftCount: number;
  shiftTotalSeconds: number;
  shiftAvgSeconds: number;
  hostedShifts: number;
  loaAccepted: number;
  loaDenied: number;
  loaPending: number;
  loaDurationSeconds: number;
};

export type PresenceUser = {
  discordUserId: string;
  discordDisplayName: string;
  discordAvatarUrl: string | null;
};

export type PresenceResponse = {
  inGame: PresenceUser[];
};

export type ScheduledShift = {
  id: number;
  hostDiscordId: string;
  hostDisplayName: string;
  hostAvatarUrl: string | null;
  messageId: string;
  scheduledTime: string;
  status: "upcoming" | "active" | "past" | "canceled";
  canceled: boolean;
  delayed: boolean;
  attendeeCount: number;
  createdAt: string;
};

export type ScheduledShiftsResponse = {
  shifts: ScheduledShift[];
};

export type CreateShiftRequest = {
  game: "MBTA" | "WRTA";
  time: string;
  routes: string;
  busesOnDuty: string;
  notes?: string;
};

export type SupervisorInfo = {
  discordUserId: string;
  discordDisplayName: string;
  discordAvatarUrl: string | null;
  roleLevel: number;
  roleLabel: string;
};

export type SupervisorsResponse = {
  supervisors: SupervisorInfo[];
};

export type ModerationHistoryResponse = {
  targetRobloxId: string;
  targetUsername: string;
  targetAvatarUrl: string | null;
  targetProfileUrl: string | null;
  moderations: Array<{
    caseId: number;
    moderatorName: string;
    punishment: string;
    reason: string;
    createdAt: string;
  }>;
  total: number;
};

// --- API Functions ---

export const getActiveShifts = () =>
  staffFetch<ActiveShiftsResponse>("/shifts/active");

export const getLeaderboard = () =>
  staffFetch<LeaderboardResponse>("/shifts/leaderboard");

export const startShift = () =>
  staffFetch<ShiftActionResponse>("/shifts/start", { method: "POST" });

export const endShift = () =>
  staffFetch<ShiftActionResponse>("/shifts/end", { method: "POST" });

export const getModerations = (params: {
  robloxUser?: string;
  punishment?: string;
  limit?: number;
  offset?: number;
}) => {
  const qs = new URLSearchParams();
  if (params.robloxUser) qs.set("roblox_user", params.robloxUser);
  if (params.punishment) qs.set("punishment", params.punishment);
  if (params.limit) qs.set("limit", String(params.limit));
  if (params.offset !== undefined) qs.set("offset", String(params.offset));
  return staffFetch<ModerationsResponse>(`/moderations?${qs}`);
};

export const getModeration = (caseId: number) =>
  staffFetch<Moderation>(`/moderations/${caseId}`);

export const createModeration = (data: {
  robloxUser: string;
  punishment: string;
  reason: string;
}) =>
  staffFetch<CreateModerationResponse>("/moderations", {
    method: "POST",
    body: JSON.stringify(data),
  });

export const editModeration = (
  caseId: number,
  data: { punishment: string; reason: string }
) =>
  staffFetch<{ ok: boolean }>(`/moderations/${caseId}`, {
    method: "PUT",
    body: JSON.stringify(data),
  });

export const deleteModeration = (caseId: number) =>
  staffFetch<{ ok: boolean }>(`/moderations/${caseId}`, { method: "DELETE" });

export const getLoas = (status?: string) =>
  staffFetch<LOAsResponse>(`/loas${status ? `?status=${status}` : ""}`);

export const requestLoa = (data: { days: number; reason: string }) =>
  staffFetch<{ ok: boolean }>("/loas", {
    method: "POST",
    body: JSON.stringify(data),
  });

export const decideLoa = (id: number, decision: string) =>
  staffFetch<{ ok: boolean }>(`/loas/${id}/decide`, {
    method: "PUT",
    body: JSON.stringify({ decision }),
  });

export const endLoaEarly = (id: number) =>
  staffFetch<{ ok: boolean }>(`/loas/${id}/end`, { method: "PUT" });

export const getStrikes = () => staffFetch<StrikesResponse>("/strikes");

export const issueStrike = (data: {
  discordUserId: string;
  reason: string;
}) =>
  staffFetch<{ ok: boolean }>("/strikes", {
    method: "POST",
    body: JSON.stringify(data),
  });

export const removeStrike = (userId: string) =>
  staffFetch<{ ok: boolean }>(`/strikes/${userId}`, { method: "DELETE" });

export const getModStats = (discordUserId: string) =>
  staffFetch<ModStats>(`/modstats/${discordUserId}`);

export const getPresence = () => staffFetch<PresenceResponse>("/presence");

export const getSupervisors = () =>
  staffFetch<SupervisorsResponse>("/supervisors");

export const getModerationHistory = (robloxId: string) =>
  staffFetch<ModerationHistoryResponse>(`/moderations/roblox/${robloxId}`);

export const getScheduledShifts = (status?: string) =>
  staffFetch<ScheduledShiftsResponse>(
    `/scheduled-shifts${status ? `?status=${status}` : ""}`
  );

export const createScheduledShift = (data: CreateShiftRequest) =>
  staffFetch<{ ok: boolean; shift?: ScheduledShift }>("/scheduled-shifts", {
    method: "POST",
    body: JSON.stringify(data),
  });

export const cancelScheduledShift = (messageId: string, notes?: string) =>
  staffFetch<{ ok: boolean }>(`/scheduled-shifts/${messageId}/cancel`, {
    method: "POST",
    body: JSON.stringify({ notes }),
  });

export const delayScheduledShift = (
  messageId: string,
  newTime: string,
  notes?: string
) =>
  staffFetch<{ ok: boolean }>(`/scheduled-shifts/${messageId}/delay`, {
    method: "POST",
    body: JSON.stringify({ newTime, notes }),
  });

export const stopScheduledShift = (messageId: string) =>
  staffFetch<{ ok: boolean }>(`/scheduled-shifts/${messageId}/stop`, {
    method: "POST",
  });
