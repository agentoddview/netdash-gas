const API_BASE =
  import.meta.env.VITE_API_BASE_URL ?? import.meta.env.VITE_API_URL ?? "https://api.netransit.net";

const MODERATION_API_BASE = `${API_BASE}/api/moderation`;

// Frontend action identifiers used by the control-center UI.
export type ModerationActionType =
  | "server_announcement"
  | "global_announcement"
  | "kick_player"
  | "warn_player"
  | "private_message_player"
  | "respawn_player"
  | "freeze_player"
  | "alert_player"
  | "teleport_player"
  | "set_team_player"
  | "jail_player"
  | "unjail_player"
  | "shutdown_server"
  | "temp_ban_player"
  | "perm_ban_player"
  | "unban_player";

// Backend command enums expected by POST /api/moderation/commands.
export type ModerationBackendAction =
  | "announce"
  | "global_announce"
  | "kick"
  | "warn"
  | "private_message"
  | "respawn"
  | "freeze"
  | "alert"
  | "teleport"
  | "team"
  | "jail"
  | "unjail"
  | "shutdown"
  | "temp_ban"
  | "perm_ban"
  | "unban";

export const MODERATION_ACTION_TO_BACKEND_ACTION: Record<
  ModerationActionType,
  ModerationBackendAction
> = {
  server_announcement: "announce",
  global_announcement: "global_announce",
  kick_player: "kick",
  warn_player: "warn",
  private_message_player: "private_message",
  respawn_player: "respawn",
  freeze_player: "freeze",
  alert_player: "alert",
  teleport_player: "teleport",
  set_team_player: "team",
  jail_player: "jail",
  unjail_player: "unjail",
  shutdown_server: "shutdown",
  temp_ban_player: "temp_ban",
  perm_ban_player: "perm_ban",
  unban_player: "unban",
};

const BACKEND_ACTION_TO_FRONTEND_ACTION: Record<
  ModerationBackendAction,
  ModerationActionType
> = {
  announce: "server_announcement",
  global_announce: "global_announcement",
  kick: "kick_player",
  warn: "warn_player",
  private_message: "private_message_player",
  respawn: "respawn_player",
  freeze: "freeze_player",
  alert: "alert_player",
  teleport: "teleport_player",
  team: "set_team_player",
  jail: "jail_player",
  unjail: "unjail_player",
  shutdown: "shutdown_server",
  temp_ban: "temp_ban_player",
  perm_ban: "perm_ban_player",
  unban: "unban_player",
};

export const toBackendModerationAction = (
  action: ModerationActionType
): ModerationBackendAction => MODERATION_ACTION_TO_BACKEND_ACTION[action];

export type CreateModerationCommandInput = {
  game: string;
  action: ModerationActionType;
  serverId?: string | null;
  userId?: number | null;
  targetUsername?: string | null;
  destinationUserId?: number | null;
  destinationUsername?: string | null;
  teamName?: string | null;
  reason?: string | null;
  message?: string | null;
  durationMinutes?: number | null;
};

// Frontend domain types normalized from backend responses.
export type ModerationCommandRecord = {
  id: string;
  action: ModerationActionType | string;
  targetUserId: number | null;
  targetUsername: string | null;
  targetDisplayName: string | null;
  moderatorUserId: number | null;
  moderatorUsername: string | null;
  moderatorDisplayName: string | null;
  serverId: string | null;
  serverName: string | null;
  status: string;
  createdAt: string | null;
  reason: string | null;
  message: string | null;
  result: string | null;
  error: string | null;
  durationMinutes: number | null;
  activeBan: boolean | null;
  payload: Record<string, unknown> | null;
  destinationUserId: number | null;
  destinationUsername: string | null;
  teamName: string | null;
};

export type ModerationBanRecord = {
  id: string;
  targetUserId: number | null;
  targetUsername: string | null;
  targetDisplayName: string | null;
  reason: string | null;
  issuedByUserId: number | null;
  issuedByUsername: string | null;
  issuedByDisplayName: string | null;
  issuedAt: string | null;
  expiresAt: string | null;
  revokedAt: string | null;
  active: boolean;
  permanent: boolean;
  serverId: string | null;
  serverName: string | null;
};

export type ModerationCommandCreateResponse = {
  ok: boolean;
  commandId: string | null;
  status: string | null;
  message: string | null;
};

export class ModerationApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "ModerationApiError";
    this.status = status;
  }
}

type QueryValue = string | number | boolean | null | undefined;

type QueryParams = Record<string, QueryValue>;

type ListCommandsInput = {
  game: string;
  limit?: number;
};

type ListBansInput = {
  game: string;
  limit?: number;
};

type RevokeModerationBanInput = {
  game: string;
  banId: string;
};

// Backend response normalization helpers. The moderation API is still tolerant of
// a small number of transitional response envelopes so the UI can remain stable
// while the backend contract settles.

const buildModerationUrl = (path: string, query?: QueryParams) => {
  const searchParams = new URLSearchParams();
  if (query) {
    Object.entries(query).forEach(([key, value]) => {
      if (value === undefined || value === null || value === "") return;
      searchParams.set(key, String(value));
    });
  }
  const queryString = searchParams.toString();
  return `${MODERATION_API_BASE}${path}${queryString ? `?${queryString}` : ""}`;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const toStringOrNull = (value: unknown): string | null => {
  if (typeof value === "string") {
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : null;
  }
  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  return null;
};

const toNumberOrNull = (value: unknown): number | null => {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim().length > 0) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
};

const toBooleanOrNull = (value: unknown): boolean | null => {
  if (typeof value === "boolean") return value;
  if (typeof value === "string") {
    if (value === "true") return true;
    if (value === "false") return false;
  }
  return null;
};

const firstString = (record: Record<string, unknown> | null, ...keys: string[]): string | null => {
  if (!record) return null;
  for (const key of keys) {
    const value = toStringOrNull(record[key]);
    if (value !== null) return value;
  }
  return null;
};

const firstNumber = (record: Record<string, unknown> | null, ...keys: string[]): number | null => {
  if (!record) return null;
  for (const key of keys) {
    const value = toNumberOrNull(record[key]);
    if (value !== null) return value;
  }
  return null;
};

const firstBoolean = (record: Record<string, unknown> | null, ...keys: string[]): boolean | null => {
  if (!record) return null;
  for (const key of keys) {
    const value = toBooleanOrNull(record[key]);
    if (value !== null) return value;
  }
  return null;
};

const firstRecord = (
  record: Record<string, unknown> | null,
  ...keys: string[]
): Record<string, unknown> | null => {
  if (!record) return null;
  for (const key of keys) {
    const value = record[key];
    if (isRecord(value)) return value;
  }
  return null;
};

const extractList = (data: unknown, keys: string[]): unknown[] => {
  if (Array.isArray(data)) return data;
  const record = isRecord(data) ? data : null;
  if (!record) return [];

  for (const key of keys) {
    const value = record[key];
    if (Array.isArray(value)) return value;
  }

  const nestedData = isRecord(record.data) ? record.data : null;
  if (!nestedData) return [];

  for (const key of keys) {
    const value = nestedData[key];
    if (Array.isArray(value)) return value;
  }

  return [];
};

const parseResponseBody = async (response: Response): Promise<unknown> => {
  const text = await response.text();
  if (!text) return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return text;
  }
};

const extractErrorMessage = (body: unknown, fallback: string): string => {
  if (typeof body === "string" && body.trim().length > 0) return body;
  if (isRecord(body)) {
    return (
      firstString(body, "error", "message", "detail", "details") ??
      fallback
    );
  }
  return fallback;
};

const moderationRequest = async (
  path: string,
  options?: RequestInit,
  query?: QueryParams
): Promise<unknown> => {
  const response = await fetch(buildModerationUrl(path, query), {
    ...options,
    credentials: "include",
    cache: "no-store",
    headers: {
      ...(options?.body ? { "Content-Type": "application/json" } : {}),
      ...options?.headers,
    },
  });

  const body = await parseResponseBody(response);

  if (!response.ok) {
    throw new ModerationApiError(
      extractErrorMessage(body, `Moderation API error ${response.status}`),
      response.status
    );
  }

  return body;
};

const compactPayload = (
  input: Omit<CreateModerationCommandInput, "game">
): Record<string, string | number> => {
  const payload: Record<string, string | number> = {
    action: toBackendModerationAction(input.action),
  };

  if (typeof input.serverId === "string" && input.serverId.trim().length > 0) {
    payload.serverId = input.serverId.trim();
  }
  if (typeof input.userId === "number" && Number.isFinite(input.userId)) {
    payload.userId = input.userId;
  }
  if (typeof input.targetUsername === "string" && input.targetUsername.trim().length > 0) {
    payload.targetUsername = input.targetUsername.trim();
  }
  if (typeof input.destinationUserId === "number" && Number.isFinite(input.destinationUserId)) {
    payload.destinationUserId = input.destinationUserId;
  }
  if (
    typeof input.destinationUsername === "string" &&
    input.destinationUsername.trim().length > 0
  ) {
    payload.destinationUsername = input.destinationUsername.trim();
  }
  if (typeof input.teamName === "string" && input.teamName.trim().length > 0) {
    payload.teamName = input.teamName.trim();
  }
  if (typeof input.reason === "string" && input.reason.trim().length > 0) {
    payload.reason = input.reason.trim();
  }
  if (typeof input.message === "string" && input.message.trim().length > 0) {
    payload.message = input.message.trim();
  }
  if (typeof input.durationMinutes === "number" && Number.isFinite(input.durationMinutes)) {
    payload.durationSeconds = Math.max(1, Math.round(input.durationMinutes * 60));
  }

  return payload;
};

const normalizeCommandRecord = (value: unknown, index: number): ModerationCommandRecord => {
  const record = isRecord(value) ? value : null;
  const target = isRecord(record?.target) ? record.target : null;
  const moderator = isRecord(record?.moderator) ? record.moderator : null;
  const server = isRecord(record?.server) ? record.server : null;
  const ban = isRecord(record?.ban) ? record.ban : null;
  const payload = firstRecord(record, "payload", "metadata");
  const rawAction = firstString(record, "action", "actionType", "type") ?? "unknown";
  const action =
    rawAction in BACKEND_ACTION_TO_FRONTEND_ACTION
      ? BACKEND_ACTION_TO_FRONTEND_ACTION[rawAction as ModerationBackendAction]
      : rawAction;

  return {
    id:
      firstString(record, "id", "commandId", "uuid") ??
      `command-${firstString(record, "createdAt", "requestedAt", "timestamp") ?? index}`,
    action,
    targetUserId:
      firstNumber(target, "userId", "robloxUserId") ??
      firstNumber(record, "targetUserId", "userId", "robloxUserId"),
    targetUsername:
      firstString(target, "username", "targetUsername") ??
      firstString(record, "targetUsername", "username"),
    targetDisplayName:
      firstString(target, "displayName", "name") ??
      firstString(record, "targetDisplayName", "displayName"),
    moderatorUserId:
      firstNumber(moderator, "userId", "robloxUserId") ??
      firstNumber(record, "moderatorUserId", "issuedByUserId"),
    moderatorUsername:
      firstString(moderator, "username") ??
      firstString(record, "moderatorUsername", "issuedByUsername"),
    moderatorDisplayName:
      firstString(moderator, "displayName", "name") ??
      firstString(record, "moderatorDisplayName", "moderatorName", "issuedByDisplayName"),
    serverId:
      firstString(server, "id", "serverId") ??
      firstString(record, "serverId", "targetServerId"),
    serverName:
      firstString(server, "name", "label") ??
      firstString(record, "serverName", "targetServerName"),
    status: firstString(record, "status", "state") ?? "unknown",
    createdAt: firstString(record, "createdAt", "requestedAt", "timestamp", "created_at"),
    reason: firstString(record, "reason"),
    message: firstString(record, "message", "announcement"),
    result: firstString(record, "result", "resultMessage", "response"),
    error: firstString(record, "error", "errorMessage"),
    durationMinutes:
      firstNumber(record, "durationMinutes", "duration_minutes") ??
      firstNumber(ban, "durationMinutes", "duration_minutes"),
    activeBan:
      firstBoolean(record, "activeBan") ??
      firstBoolean(ban, "active", "isActive"),
    payload,
    destinationUserId:
      firstNumber(payload, "destinationUserId", "destination_user_id") ??
      firstNumber(record, "destinationUserId", "destination_user_id"),
    destinationUsername:
      firstString(payload, "destinationUsername", "destination_username") ??
      firstString(record, "destinationUsername", "destination_username"),
    teamName:
      firstString(payload, "teamName", "team_name") ??
      firstString(record, "teamName", "team_name"),
  };
};

const normalizeBanRecord = (value: unknown, index: number): ModerationBanRecord => {
  const record = isRecord(value) ? value : null;
  const target = isRecord(record?.target) ? record.target : null;
  const moderator = isRecord(record?.issuedBy) ? record.issuedBy : isRecord(record?.moderator) ? record.moderator : null;
  const server = isRecord(record?.server) ? record.server : null;
  const active = firstBoolean(record, "active", "isActive");
  const permanent =
    firstBoolean(record, "permanent", "isPermanent") ??
    (!firstString(record, "expiresAt", "expires_at") && !firstNumber(record, "durationMinutes"));

  return {
    id:
      firstString(record, "id", "banId", "uuid") ??
      `ban-${firstString(record, "issuedAt", "createdAt") ?? index}`,
    targetUserId:
      firstNumber(target, "userId", "robloxUserId") ??
      firstNumber(record, "targetUserId", "userId", "robloxUserId"),
    targetUsername:
      firstString(target, "username", "targetUsername") ??
      firstString(record, "targetUsername", "username"),
    targetDisplayName:
      firstString(target, "displayName", "name") ??
      firstString(record, "targetDisplayName", "displayName"),
    reason: firstString(record, "reason"),
    issuedByUserId:
      firstNumber(moderator, "userId", "robloxUserId") ??
      firstNumber(record, "issuedByUserId", "moderatorUserId"),
    issuedByUsername:
      firstString(moderator, "username") ??
      firstString(record, "issuedByUsername", "moderatorUsername"),
    issuedByDisplayName:
      firstString(moderator, "displayName", "name") ??
      firstString(record, "issuedByDisplayName", "moderatorDisplayName", "issuedBy"),
    issuedAt: firstString(record, "issuedAt", "createdAt", "created_at"),
    expiresAt: firstString(record, "expiresAt", "expires_at"),
    revokedAt: firstString(record, "revokedAt", "revoked_at"),
    active: active ?? !firstString(record, "revokedAt", "revoked_at"),
    permanent,
    serverId:
      firstString(server, "id", "serverId") ??
      firstString(record, "serverId"),
    serverName:
      firstString(server, "name", "label") ??
      firstString(record, "serverName"),
  };
};

const normalizeCommandCreateResponse = (data: unknown): ModerationCommandCreateResponse => {
  const record = isRecord(data) ? data : null;
  const command = isRecord(record?.command) ? record.command : null;

  return {
    ok: true,
    commandId:
      firstString(command, "id", "commandId", "uuid") ??
      firstString(record, "id", "commandId", "uuid"),
    status: firstString(command, "status", "state") ?? firstString(record, "status", "state"),
    message: firstString(record, "message", "result"),
  };
};

export const createModerationCommand = async (
  input: CreateModerationCommandInput
): Promise<ModerationCommandCreateResponse> => {
  const body = compactPayload(input);
  const data = await moderationRequest(
    "/commands",
    {
      method: "POST",
      body: JSON.stringify(body),
    },
    { game: input.game }
  );
  return normalizeCommandCreateResponse(data);
};

export const listModerationCommands = async (
  input: ListCommandsInput
): Promise<ModerationCommandRecord[]> => {
  const data = await moderationRequest("/commands", undefined, {
    game: input.game,
    limit: input.limit,
  });
  return extractList(data, ["commands", "items", "rows"]).map((item, index) =>
    normalizeCommandRecord(item, index)
  );
};

export const listModerationBans = async (
  input: ListBansInput
): Promise<ModerationBanRecord[]> => {
  const data = await moderationRequest("/bans", undefined, {
    game: input.game,
    limit: input.limit,
  });
  return extractList(data, ["bans", "items", "rows"]).map((item, index) =>
    normalizeBanRecord(item, index)
  );
};

export const revokeModerationBan = async (
  input: RevokeModerationBanInput
): Promise<void> => {
  try {
    await moderationRequest(
      `/bans/${encodeURIComponent(input.banId)}/revoke`,
      { method: "POST" },
      { game: input.game }
    );
    return;
  } catch (error) {
    if (
      error instanceof ModerationApiError &&
      [404, 405, 501].includes(error.status)
    ) {
      await moderationRequest(
        `/bans/${encodeURIComponent(input.banId)}`,
        { method: "DELETE" },
        { game: input.game }
      );
      return;
    }
    throw error;
  }
};
