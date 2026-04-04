import type { NotificationCategory } from "../DashboardPreferencesContext";

type EventSnapshot = {
  username?: string | null;
  displayName?: string | null;
  role?: string | null;
  team?: string | null;
  vehicle?: string | null;
  bus?: string | null;
  routeCode?: string | null;
  currentStop?: string | null;
  nextStop?: string | null;
  cash?: number | null;
};

type EventLike = {
  robloxUserId?: number | null;
  username?: string | null;
  displayName?: string | null;
  category?: string | null;
  type?: string | null;
  value?: number | null;
  payload?: Record<string, unknown> | null;
};

export type PlayerEventTextPart =
  | {
      kind: "text";
      text: string;
    }
  | {
      kind: "player";
      text: string;
      robloxUserId: number;
    }
  | {
      kind: "stop";
      text: string;
      stopName: string;
    }
  | {
      kind: "cash";
      text: string;
      robloxUserId: number;
    };

export type PlayerEventDescription = {
  category: NotificationCategory;
  title: string;
  detail: string | null;
  titleParts: PlayerEventTextPart[];
  detailParts: PlayerEventTextPart[];
};

export const PLAYER_EVENT_CATEGORY_COLORS: Record<
  NotificationCategory,
  string
> = {
  joins: "#22c55e",
  leaves: "#f87171",
  cash: "#facc15",
  bus: "#38bdf8",
  route: "#fb923c",
  stop: "#60a5fa",
  team: "#c084fc",
  other: "#94a3b8",
};

export const coerceNotificationCategory = (
  value: string | null | undefined
): NotificationCategory => {
  switch (value) {
    case "joins":
    case "leaves":
    case "cash":
    case "bus":
    case "route":
    case "stop":
    case "team":
      return value;
    default:
      return "other";
  }
};

const toNullableString = (value: unknown): string | null => {
  if (typeof value === "string") {
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : null;
  }
  if (typeof value === "number" && Number.isFinite(value)) {
    return String(value);
  }
  return null;
};

const toNullableNumber = (value: unknown): number | null => {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim().length > 0) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
};

const humanizeToken = (value: string | null | undefined) => {
  if (!value) return "update";
  return value
    .replace(/[_-]+/g, " ")
    .split(" ")
    .map((part) => (part ? `${part[0].toUpperCase()}${part.slice(1)}` : part))
    .join(" ");
};

const getSnapshot = (
  payload: Record<string, unknown> | null | undefined,
  key: "previous" | "current"
): EventSnapshot | null => {
  if (!payload) return null;
  const candidate = payload[key];
  if (!candidate || typeof candidate !== "object") return null;
  const row = candidate as Record<string, unknown>;
  return {
    username: toNullableString(row.username),
    displayName: toNullableString(row.displayName),
    role: toNullableString(row.role),
    team: toNullableString(row.team),
    vehicle: toNullableString(row.vehicle),
    bus: toNullableString(row.bus),
    routeCode: toNullableString(row.routeCode),
    currentStop: toNullableString(row.currentStop),
    nextStop: toNullableString(row.nextStop),
    cash: toNullableNumber(row.cash),
  };
};

const formatCurrency = (value: number | null | undefined) => {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  return `$${value.toLocaleString()}`;
};

const formatCurrencyDelta = (value: number | null | undefined) => {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  if (value > 0) return `+$${value.toLocaleString()}`;
  if (value < 0) return `-$${Math.abs(value).toLocaleString()}`;
  return "$0";
};

const resolvePlayerName = (
  event: EventLike,
  current: EventSnapshot | null,
  previous: EventSnapshot | null
) => {
  return (
    current?.displayName ??
    current?.username ??
    previous?.displayName ??
    previous?.username ??
    event.displayName ??
    event.username ??
    "Player"
  );
};

const describeVehicle = (snapshot: EventSnapshot | null) => {
  if (!snapshot) return null;
  return snapshot.bus ?? snapshot.vehicle ?? null;
};

const describeTeam = (snapshot: EventSnapshot | null) => {
  if (!snapshot) return null;
  return snapshot.team ?? snapshot.role ?? null;
};

const isValidRobloxUserId = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value) && value > 0;

const textPart = (text: string): PlayerEventTextPart => ({
  kind: "text",
  text,
});

const playerPart = (
  text: string,
  robloxUserId: number | null | undefined
): PlayerEventTextPart =>
  isValidRobloxUserId(robloxUserId)
    ? {
        kind: "player",
        text,
        robloxUserId,
      }
    : textPart(text);

const stopPart = (stopName: string | null | undefined): PlayerEventTextPart => {
  const trimmed = typeof stopName === "string" ? stopName.trim() : "";
  return trimmed.length > 0
    ? {
        kind: "stop",
        text: trimmed,
        stopName: trimmed,
      }
    : textPart("a stop");
};

const cashPart = (
  text: string,
  robloxUserId: number | null | undefined
): PlayerEventTextPart =>
  isValidRobloxUserId(robloxUserId)
    ? {
        kind: "cash",
        text,
        robloxUserId,
      }
    : textPart(text);

const partsToText = (parts: PlayerEventTextPart[]) =>
  parts.map((part) => part.text).join("");

export const describePlayerEvent = (
  event: EventLike
): PlayerEventDescription => {
  const category = coerceNotificationCategory(event.category);
  const payload = event.payload ?? null;
  const previous = getSnapshot(payload, "previous");
  const current = getSnapshot(payload, "current");
  const playerName = resolvePlayerName(event, current, previous);
  const cashDelta = formatCurrencyDelta(event.value ?? null);
  const currentCash = formatCurrency(current?.cash ?? null);
  const previousVehicle = describeVehicle(previous);
  const currentVehicle = describeVehicle(current);
  const previousRoute = previous?.routeCode ?? null;
  const currentRoute = current?.routeCode ?? null;
  const currentStop = current?.currentStop ?? null;
  const nextStop = current?.nextStop ?? null;
  const previousTeam = describeTeam(previous);
  const currentTeam = describeTeam(current);
  const actor = playerPart(playerName, event.robloxUserId);

  const finalizeDescription = (
    titleParts: PlayerEventTextPart[],
    detailParts: PlayerEventTextPart[] = []
  ): PlayerEventDescription => {
    const title = partsToText(titleParts).trim();
    const detail = partsToText(detailParts).trim();
    return {
      category,
      title,
      detail: detail.length > 0 ? detail : null,
      titleParts,
      detailParts,
    };
  };

  switch (event.type) {
    case "join":
      return finalizeDescription(
        [actor, textPart(" joined")],
        currentTeam
          ? [textPart("Spawned as "), textPart(currentTeam)]
          : [textPart("Entered the selected server.")]
      );
    case "leave":
      return finalizeDescription(
        [actor, textPart(" left")],
        previousRoute
          ? [textPart(`Last active on route ${previousRoute}.`)]
          : [textPart("Left the selected server.")]
      );
    case "bus_spawned":
      return finalizeDescription(
        [actor, textPart(" spawned a bus")],
        currentVehicle
          ? [textPart(`Vehicle ${currentVehicle}`)]
          : [textPart("Vehicle assigned.")]
      );
    case "bus_changed":
      return finalizeDescription(
        [actor, textPart(" changed bus")],
        [
          textPart(
            previousVehicle && currentVehicle
              ? `${previousVehicle} -> ${currentVehicle}`
              : currentVehicle ?? previousVehicle ?? "Vehicle updated."
          ),
        ]
      );
    case "route_started":
      return finalizeDescription(
        [
          actor,
          textPart(" started route"),
          ...(currentRoute ? [textPart(` ${currentRoute}`)] : []),
        ],
        currentStop
          ? [textPart("Current stop "), stopPart(currentStop), textPart(".")]
          : [textPart("Entered service.")]
      );
    case "route_changed":
      return finalizeDescription(
        [actor, textPart(" changed route")],
        [
          textPart(
            previousRoute && currentRoute
              ? `${previousRoute} -> ${currentRoute}`
              : currentRoute ?? previousRoute ?? "Route updated."
          ),
        ]
      );
    case "route_cleared":
      return finalizeDescription(
        [actor, textPart(" cleared the route")],
        previousRoute
          ? [textPart(`Previous route ${previousRoute}.`)]
          : [textPart("Returned to no assigned route.")]
      );
    case "stop_changed":
      return finalizeDescription(
        [actor, textPart(" reached "), stopPart(currentStop)],
        nextStop
          ? [textPart("Next stop "), stopPart(nextStop), textPart(".")]
          : [textPart("Stop progression updated.")]
      );
    case "team_changed":
      return finalizeDescription(
        [actor, textPart(" changed team")],
        [
          textPart(
            previousTeam && currentTeam
              ? `${previousTeam} -> ${currentTeam}`
              : currentTeam ?? previousTeam ?? "Role updated."
          ),
        ]
      );
    case "cash_changed":
      return finalizeDescription(
        cashDelta
          ? [actor, textPart(" cash "), cashPart(cashDelta, event.robloxUserId)]
          : [actor, textPart(" cash updated")],
        currentCash
          ? [
              textPart("Current balance "),
              cashPart(currentCash, event.robloxUserId),
              textPart("."),
            ]
          : [textPart("Cash snapshot updated.")]
      );
    default:
      return finalizeDescription(
        [
          actor,
          textPart(
            ` ${humanizeToken(
              event.type ?? event.category ?? "update"
            ).toLowerCase()}`
          ),
        ],
        currentRoute
          ? [
              textPart(`Route ${currentRoute}`),
              ...(currentStop
                ? [textPart(", stop "), stopPart(currentStop)]
                : []),
              textPart("."),
            ]
          : [
              textPart(
                currentTeam ??
                  currentVehicle ??
                  currentCash ??
                  "Live progression updated."
              ),
            ]
      );
  }
};
