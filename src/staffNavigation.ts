import type { ModerationActionType } from "./api/moderation";

export type StaffTab =
  | "overview"
  | "leaderboard"
  | "controlcenter"
  | "moderations"
  | "loa"
  | "shifts"
  | "strikes"
  | "mystats";

export type StaffModerationPreset = {
  action?: ModerationActionType;
  serverId?: string | null;
  userId?: number | null;
  targetUsername?: string | null;
  destinationUserId?: number | null;
  destinationUsername?: string | null;
  teamName?: string | null;
  reason?: string | null;
  message?: string | null;
  durationMinutes?: number | null;
  playerSearch?: string | null;
};

export type StaffRouteState = {
  staffTab?: StaffTab;
  moderationPreset?: StaffModerationPreset | null;
  scrollTarget?: string | null;
};

export const STAFF_CONTROL_CENTER_TARGET = "staff-control-center";

export const createStaffControlCenterState = (
  preset?: StaffModerationPreset | null,
  scrollTarget: string | null = STAFF_CONTROL_CENTER_TARGET
): StaffRouteState => ({
  staffTab: "controlcenter",
  moderationPreset: preset ?? null,
  scrollTarget,
});

export const isStaffTab = (value: unknown): value is StaffTab =>
  value === "overview" ||
  value === "leaderboard" ||
  value === "controlcenter" ||
  value === "moderations" ||
  value === "loa" ||
  value === "shifts" ||
  value === "strikes" ||
  value === "mystats";
