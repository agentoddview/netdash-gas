import type { AuthUser } from "../AuthGate";

type ModerationPermissions = AuthUser["permissions"];

export const canAccessModeration = (permissions?: ModerationPermissions | null): boolean =>
  Boolean(permissions?.canAccessModeration ?? permissions?.canModerate);

export const canSubmitModerationCommands = (permissions?: ModerationPermissions | null): boolean =>
  Boolean(permissions?.canSubmitModerationCommands ?? canAccessModeration(permissions));

export const canViewModerationHistory = (permissions?: ModerationPermissions | null): boolean =>
  Boolean(permissions?.canViewModerationHistory ?? canAccessModeration(permissions));

export const canViewModerationBans = (permissions?: ModerationPermissions | null): boolean =>
  Boolean(permissions?.canViewModerationBans ?? canAccessModeration(permissions));

export const canRevokeModerationBans = (permissions?: ModerationPermissions | null): boolean =>
  Boolean(permissions?.canRevokeBans ?? canAccessModeration(permissions));
