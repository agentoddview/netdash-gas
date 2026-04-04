import React, { useDeferredValue, useEffect, useMemo, useState } from "react";
import AppShell from "./components/AppShell";
import { Avatar } from "./components/Avatar";
import { useAuth } from "./AuthGate";
import { globalStyles, shortenServerId, type Player, type Server } from "./dashboard";
import { useGameSlug } from "./GameContext";
import { useAvatar } from "./hooks/useAvatar";
import { useLivePlayers } from "./hooks/useLivePlayers";
import {
  useCreateModerationCommand,
  useModerationBans,
  useModerationCommandHistory,
  useRevokeModerationBan,
  type ModerationActionType,
  type ModerationBanRecord,
  type ModerationCommandRecord,
} from "./hooks/useModerationControl";
import {
  canAccessModeration,
  canRevokeModerationBans,
  canSubmitModerationCommands,
  canViewModerationBans,
  canViewModerationHistory,
} from "./utils/moderationPermissions";
import type { StaffModerationPreset } from "./staffNavigation";

type ActionConfig = {
  value: ModerationActionType;
  label: string;
  description: string;
  requiresServer: boolean;
  requiresPlayer: boolean;
  requiresLivePlayerSelection: boolean;
  requiresDestinationPlayer: boolean;
  requiresTeamSelection: boolean;
  allowsManualUserId: boolean;
  requiresMessage: boolean;
  requiresReason: boolean;
  requiresDuration: boolean;
  confirmTone?: "kick" | "perm_ban" | "unban";
  submitLabel: string;
  targetHelp: string;
  messageLabel?: string;
  messagePlaceholder?: string;
  reasonLabel?: string;
  reasonPlaceholder?: string;
};

type DurationUnit = "minutes" | "hours" | "days";

type FeedbackScope = "command" | "ban";

type FeedbackTone = "success" | "error" | "info";

type ModerationFeedback = {
  scope: FeedbackScope;
  tone: FeedbackTone;
  message: string;
};

type CommandToastTone = "pending" | "success" | "error";

type CommandToast = {
  tone: CommandToastTone;
  title: string;
  detail: string;
};

type LiveTargetPlayer = {
  userId: number;
  username: string;
  displayName: string;
  serverId: string;
  serverLabel: string;
  role: string;
};

const ALL_SERVERS_VALUE = "__all_servers__";
const COMMAND_HISTORY_PAGE_SIZE = 10;
const TEAM_OPTIONS = ["Passenger", "Bus Operator", "Transit Police"] as const;

const ACTIONS: ActionConfig[] = [
  {
    value: "server_announcement",
    label: "Server Banner",
    description: "Set or clear the persistent Adonis banner on one live server.",
    requiresServer: true,
    requiresPlayer: false,
    requiresLivePlayerSelection: false,
    requiresDestinationPlayer: false,
    requiresTeamSelection: false,
    allowsManualUserId: false,
    requiresMessage: true,
    requiresReason: false,
    requiresDuration: false,
    submitLabel: "Queue Server Banner",
    targetHelp: "Choose a live server. Enter banner text, or use 'off' to clear the banner.",
    messageLabel: "Banner Message",
    messagePlaceholder: "Banner text, or 'off' to clear the banner",
  },
  {
    value: "global_announcement",
    label: "Global Banner",
    description: "Set or clear the persistent Adonis banner on all live servers.",
    requiresServer: false,
    requiresPlayer: false,
    requiresLivePlayerSelection: false,
    requiresDestinationPlayer: false,
    requiresTeamSelection: false,
    allowsManualUserId: false,
    requiresMessage: true,
    requiresReason: false,
    requiresDuration: false,
    submitLabel: "Queue Global Banner",
    targetHelp: "Targets all currently live servers. Enter banner text, or use 'off' to clear the banner.",
    messageLabel: "Banner Message",
    messagePlaceholder: "Banner text, or 'off' to clear the banner",
  },
  {
    value: "kick_player",
    label: "Kick Player",
    description: "Remove a player from a selected live server.",
    requiresServer: true,
    requiresPlayer: true,
    requiresLivePlayerSelection: true,
    requiresDestinationPlayer: false,
    requiresTeamSelection: false,
    allowsManualUserId: false,
    requiresMessage: false,
    requiresReason: true,
    requiresDuration: false,
    confirmTone: "kick",
    submitLabel: "Queue Kick",
    targetHelp: "Kick targets should be selected from the live player list on the chosen server.",
  },
  {
    value: "warn_player",
    label: "Warn Player",
    description: "Deliver a warning to a player on a selected live server.",
    requiresServer: true,
    requiresPlayer: true,
    requiresLivePlayerSelection: true,
    requiresDestinationPlayer: false,
    requiresTeamSelection: false,
    allowsManualUserId: false,
    requiresMessage: false,
    requiresReason: true,
    requiresDuration: false,
    submitLabel: "Queue Warning",
    targetHelp: "Warnings target a live player on the selected server and record the reason in history.",
  },
  {
    value: "private_message_player",
    label: "Private Message",
    description: "Send a direct Adonis private message to a live player on one server.",
    requiresServer: true,
    requiresPlayer: true,
    requiresLivePlayerSelection: true,
    requiresDestinationPlayer: false,
    requiresTeamSelection: false,
    allowsManualUserId: false,
    requiresMessage: true,
    requiresReason: false,
    requiresDuration: false,
    submitLabel: "Queue Private Message",
    targetHelp: "Private messages target a live player on the selected server.",
    messageLabel: "Private Message",
    messagePlaceholder: "Message to send privately",
  },
  {
    value: "respawn_player",
    label: "Respawn Player",
    description: "Force a player to respawn on a selected live server.",
    requiresServer: true,
    requiresPlayer: true,
    requiresLivePlayerSelection: true,
    requiresDestinationPlayer: false,
    requiresTeamSelection: false,
    allowsManualUserId: false,
    requiresMessage: false,
    requiresReason: false,
    requiresDuration: false,
    submitLabel: "Queue Respawn",
    targetHelp: "Respawn targets must be selected from the live player list on the chosen server.",
  },
  {
    value: "freeze_player",
    label: "Freeze Player",
    description: "Freeze a live player on a selected server using Adonis.",
    requiresServer: true,
    requiresPlayer: true,
    requiresLivePlayerSelection: true,
    requiresDestinationPlayer: false,
    requiresTeamSelection: false,
    allowsManualUserId: false,
    requiresMessage: false,
    requiresReason: false,
    requiresDuration: false,
    submitLabel: "Queue Freeze",
    targetHelp: "Freeze targets must be selected from the live player list on the chosen server.",
  },
  {
    value: "alert_player",
    label: "Alert Player",
    description: "Open an Adonis alert prompt for a live player on one server.",
    requiresServer: true,
    requiresPlayer: true,
    requiresLivePlayerSelection: true,
    requiresDestinationPlayer: false,
    requiresTeamSelection: false,
    allowsManualUserId: false,
    requiresMessage: true,
    requiresReason: false,
    requiresDuration: false,
    submitLabel: "Queue Alert",
    targetHelp: "Alerts target a live player on the selected server and require a message.",
    messageLabel: "Alert Message",
    messagePlaceholder: "Alert text to show to the player",
  },
  {
    value: "teleport_player",
    label: "Teleport Player",
    description: "Teleport one live player to another player on the same live server.",
    requiresServer: true,
    requiresPlayer: true,
    requiresLivePlayerSelection: true,
    requiresDestinationPlayer: true,
    requiresTeamSelection: false,
    allowsManualUserId: false,
    requiresMessage: false,
    requiresReason: false,
    requiresDuration: false,
    submitLabel: "Queue Teleport",
    targetHelp: "Choose a live player to move, then choose another live player on the same server as the destination.",
  },
  {
    value: "set_team_player",
    label: "Change Team",
    description: "Move a live player to Passenger, Bus Operator, or Transit Police.",
    requiresServer: true,
    requiresPlayer: true,
    requiresLivePlayerSelection: true,
    requiresDestinationPlayer: false,
    requiresTeamSelection: true,
    allowsManualUserId: false,
    requiresMessage: false,
    requiresReason: false,
    requiresDuration: false,
    submitLabel: "Queue Team Change",
    targetHelp: "Choose a live player on the selected server, then pick the destination team.",
  },
  {
    value: "jail_player",
    label: "Jail Player",
    description: "Jail a player on a selected live server using Adonis.",
    requiresServer: true,
    requiresPlayer: true,
    requiresLivePlayerSelection: true,
    requiresDestinationPlayer: false,
    requiresTeamSelection: false,
    allowsManualUserId: false,
    requiresMessage: false,
    requiresReason: false,
    requiresDuration: false,
    submitLabel: "Queue Jail",
    targetHelp: "Jail targets must be selected from the live player list on the chosen server.",
  },
  {
    value: "unjail_player",
    label: "Unjail Player",
    description: "Release a jailed player on a selected live server.",
    requiresServer: true,
    requiresPlayer: true,
    requiresLivePlayerSelection: true,
    requiresDestinationPlayer: false,
    requiresTeamSelection: false,
    allowsManualUserId: false,
    requiresMessage: false,
    requiresReason: false,
    requiresDuration: false,
    submitLabel: "Queue Unjail",
    targetHelp: "Unjail targets must be selected from the live player list on the chosen server.",
  },
  {
    value: "shutdown_server",
    label: "Shutdown Server",
    description: "Shut down one live server through Adonis.",
    requiresServer: true,
    requiresPlayer: false,
    requiresLivePlayerSelection: false,
    requiresDestinationPlayer: false,
    requiresTeamSelection: false,
    allowsManualUserId: false,
    requiresMessage: false,
    requiresReason: true,
    requiresDuration: false,
    submitLabel: "Queue Shutdown",
    targetHelp: "Choose a live server and provide the shutdown reason shown to players.",
    reasonLabel: "Shutdown Reason",
    reasonPlaceholder: "Reason shown when the server shuts down",
  },
  {
    value: "temp_ban_player",
    label: "Temp Ban Player",
    description: "Issue a temporary backend ban and sync it to live servers.",
    requiresServer: false,
    requiresPlayer: true,
    requiresLivePlayerSelection: false,
    requiresDestinationPlayer: false,
    requiresTeamSelection: false,
    allowsManualUserId: true,
    requiresMessage: false,
    requiresReason: true,
    requiresDuration: true,
    submitLabel: "Queue Temp Ban",
    targetHelp: "Supports live-player targeting or a direct Roblox user ID for offline users.",
  },
  {
    value: "perm_ban_player",
    label: "Permanent Ban Player",
    description: "Issue a permanent backend ban.",
    requiresServer: false,
    requiresPlayer: true,
    requiresLivePlayerSelection: false,
    requiresDestinationPlayer: false,
    requiresTeamSelection: false,
    allowsManualUserId: true,
    requiresMessage: false,
    requiresReason: true,
    requiresDuration: false,
    confirmTone: "perm_ban",
    submitLabel: "Queue Permanent Ban",
    targetHelp: "Supports live-player targeting or a direct Roblox user ID for offline users.",
  },
  {
    value: "unban_player",
    label: "Unban Player",
    description: "Revoke an active backend ban for a Roblox user ID.",
    requiresServer: false,
    requiresPlayer: true,
    requiresLivePlayerSelection: false,
    requiresDestinationPlayer: false,
    requiresTeamSelection: false,
    allowsManualUserId: true,
    requiresMessage: false,
    requiresReason: true,
    requiresDuration: false,
    confirmTone: "unban",
    submitLabel: "Queue Unban",
    targetHelp: "Works with user IDs even when the player is offline.",
  },
];

const TERMINAL_STATUSES = new Set([
  "completed",
  "failed",
  "revoked",
  "cancelled",
  "canceled",
  "rejected",
  "denied",
  "expired",
]);

export const moderationStyles = `
  .moderation-page {
    display: flex;
    flex-direction: column;
    gap: 20px;
  }

  .moderation-grid {
    display: grid;
    grid-template-columns: minmax(0, 1.3fr) minmax(280px, 0.7fr);
    gap: 18px;
    align-items: start;
  }

  .moderation-form {
    display: grid;
    gap: 14px;
  }

  .moderation-two-up {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 12px;
  }

  .moderation-field {
    display: grid;
    gap: 6px;
  }

  .moderation-field label,
  .moderation-field span {
    color: var(--muted);
    font-size: 12px;
    font-weight: 600;
    letter-spacing: 0.04em;
    text-transform: uppercase;
  }

  .moderation-field input,
  .moderation-field select,
  .moderation-field textarea {
    width: 100%;
    border: 1px solid var(--border);
    border-radius: 12px;
    background: rgba(255, 255, 255, 0.04);
    color: var(--text);
    padding: 11px 12px;
    font: inherit;
    outline: none;
  }

  .theme-light .moderation-field input,
  .theme-light .moderation-field select,
  .theme-light .moderation-field textarea {
    background: rgba(15, 23, 42, 0.03);
  }

  .moderation-field textarea {
    resize: vertical;
    min-height: 100px;
  }

  .moderation-form-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 10px;
  }

  .moderation-command-panel {
    position: relative;
    overflow: hidden;
  }

  .moderation-toast-layer {
    position: absolute;
    top: 18px;
    right: 18px;
    z-index: 4;
    width: min(320px, calc(100% - 36px));
    pointer-events: none;
  }

  .moderation-toast-card {
    display: grid;
    grid-template-columns: auto 1fr;
    gap: 12px;
    align-items: start;
    padding: 12px 14px;
    border-radius: 16px;
    border: 1px solid rgba(148, 163, 184, 0.2);
    background:
      linear-gradient(135deg, rgba(15, 23, 42, 0.92), rgba(15, 23, 42, 0.78));
    box-shadow:
      0 18px 40px rgba(2, 6, 23, 0.3),
      inset 0 1px 0 rgba(255, 255, 255, 0.06);
    backdrop-filter: blur(18px);
    -webkit-backdrop-filter: blur(18px);
    animation: moderation-toast-enter 220ms ease both;
  }

  .moderation-toast-card--pending {
    border-color: rgba(96, 165, 250, 0.28);
  }

  .moderation-toast-card--success {
    border-color: rgba(34, 197, 94, 0.3);
  }

  .moderation-toast-card--error {
    border-color: rgba(239, 68, 68, 0.3);
  }

  .moderation-toast-indicator {
    width: 12px;
    height: 12px;
    border-radius: 999px;
    margin-top: 5px;
    box-shadow: 0 0 0 6px rgba(255, 255, 255, 0.04);
  }

  .moderation-toast-indicator--pending {
    background: #60a5fa;
    animation: moderation-toast-pulse 1.05s ease-in-out infinite;
  }

  .moderation-toast-indicator--success {
    background: #22c55e;
  }

  .moderation-toast-indicator--error {
    background: #ef4444;
  }

  .moderation-toast-copy {
    display: grid;
    gap: 3px;
  }

  .moderation-toast-title {
    font-size: 13px;
    font-weight: 700;
    letter-spacing: 0.01em;
  }

  .moderation-toast-detail {
    color: var(--muted);
    font-size: 12px;
    line-height: 1.45;
  }

  @keyframes moderation-toast-enter {
    from {
      opacity: 0;
      transform: translateY(-10px) scale(0.98);
    }
    to {
      opacity: 1;
      transform: translateY(0) scale(1);
    }
  }

  @keyframes moderation-toast-pulse {
    0%, 100% {
      transform: scale(0.95);
      box-shadow: 0 0 0 0 rgba(96, 165, 250, 0.32);
    }
    50% {
      transform: scale(1.08);
      box-shadow: 0 0 0 8px rgba(96, 165, 250, 0);
    }
  }

  .moderation-feedback {
    margin: 0 0 14px 0;
    padding: 12px 14px;
    border-radius: 12px;
    border: 1px solid transparent;
  }

  .moderation-feedback--success {
    background: rgba(20, 83, 45, 0.36);
    color: #bbf7d0;
    border-color: rgba(34, 197, 94, 0.28);
  }

  .moderation-feedback--error {
    background: rgba(127, 29, 29, 0.36);
    color: #fecaca;
    border-color: rgba(239, 68, 68, 0.28);
  }

  .moderation-feedback--info {
    background: rgba(30, 41, 59, 0.62);
    color: #cbd5f5;
    border-color: rgba(96, 165, 250, 0.28);
  }

  .moderation-help {
    margin-top: -2px;
  }

  .moderation-sidecard {
    display: grid;
    gap: 14px;
    padding: 16px;
    border-radius: 16px;
    border: 1px solid var(--border);
    background: rgba(255, 255, 255, 0.03);
  }

  .moderation-preview {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 12px;
    border-radius: 14px;
    border: 1px solid var(--border);
    background: rgba(255, 255, 255, 0.03);
  }

  .moderation-preview .avatar {
    width: 52px;
    height: 52px;
    border-radius: 14px;
  }

  .moderation-pill-row {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }

  .moderation-player-results {
    display: grid;
    gap: 8px;
    max-height: 280px;
    overflow-y: auto;
    padding-right: 4px;
  }

  .moderation-player-option {
    width: 100%;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 11px 12px;
    border-radius: 12px;
    border: 1px solid var(--border);
    background: rgba(255, 255, 255, 0.03);
    color: var(--text);
    cursor: pointer;
    text-align: left;
  }

  .moderation-player-option:hover {
    background: rgba(59, 130, 246, 0.14);
    border-color: rgba(59, 130, 246, 0.35);
  }
` + `
  .moderation-table-wrap {
    overflow-x: auto;
  }

  .moderation-table {
    width: 100%;
    border-collapse: collapse;
    min-width: 940px;
  }

  .moderation-table th,
  .moderation-table td {
    padding: 12px 10px;
    border-bottom: 1px solid var(--border);
    vertical-align: top;
    text-align: left;
  }

  .moderation-table th {
    color: var(--muted);
    font-size: 12px;
    text-transform: uppercase;
    letter-spacing: 0.04em;
  }

  .moderation-status {
    display: inline-flex;
    align-items: center;
    border-radius: 999px;
    padding: 4px 10px;
    border: 1px solid transparent;
    font-size: 12px;
    font-weight: 600;
    text-transform: capitalize;
    white-space: nowrap;
  }

  .moderation-status--success {
    background: rgba(34, 197, 94, 0.16);
    color: #86efac;
    border-color: rgba(34, 197, 94, 0.28);
  }

  .moderation-status--failed {
    background: rgba(239, 68, 68, 0.16);
    color: #fda4af;
    border-color: rgba(239, 68, 68, 0.24);
  }

  .moderation-status--pending {
    background: rgba(250, 204, 21, 0.16);
    color: #fde68a;
    border-color: rgba(250, 204, 21, 0.24);
  }

  .moderation-status--picked-up {
    background: rgba(59, 130, 246, 0.18);
    color: #bfdbfe;
    border-color: rgba(96, 165, 250, 0.26);
  }

  .moderation-status--skipped {
    background: rgba(148, 163, 184, 0.16);
    color: #cbd5e1;
    border-color: rgba(148, 163, 184, 0.22);
  }

  .moderation-status--expired {
    background: rgba(249, 115, 22, 0.16);
    color: #fdba74;
    border-color: rgba(249, 115, 22, 0.24);
  }

  .moderation-status--revoked {
    background: rgba(168, 85, 247, 0.18);
    color: #e9d5ff;
    border-color: rgba(192, 132, 252, 0.24);
  }

  .moderation-status--neutral {
    background: rgba(148, 163, 184, 0.16);
    color: var(--text);
    border-color: rgba(148, 163, 184, 0.22);
  }

  .moderation-result-cell {
    display: grid;
    gap: 6px;
    min-width: 180px;
  }

  .moderation-result-line {
    display: grid;
    gap: 2px;
  }

  .moderation-result-label {
    color: var(--muted);
    font-size: 11px;
    text-transform: uppercase;
    letter-spacing: 0.04em;
  }

  .moderation-result-value--error {
    color: #fda4af;
  }

  .moderation-empty {
    padding: 18px;
    border-radius: 14px;
    border: 1px dashed var(--border);
    text-align: center;
  }

  .moderation-pagination {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    margin-top: 14px;
    flex-wrap: wrap;
  }

  .moderation-pagination-status {
    color: var(--muted);
    font-size: 12px;
  }
` + `
  @media (max-width: 1024px) {
    .moderation-grid {
      grid-template-columns: 1fr;
    }
  }

  @media (max-width: 720px) {
    .moderation-toast-layer {
      position: static;
      width: 100%;
      margin-bottom: 14px;
    }

    .moderation-two-up {
      grid-template-columns: 1fr;
    }

    .moderation-form-actions {
      flex-direction: column;
      align-items: stretch;
    }

    .moderation-form-actions .view-map,
    .moderation-form-actions .join-button {
      width: 100%;
      min-height: 44px;
      justify-content: center;
    }
  }
`;

const formatDateTime = (value: string | null): string => {
  if (!value) return "-";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
};

const formatActionLabel = (value: string): string => {
  const match = ACTIONS.find((action) => action.value === value);
  if (match) return match.label;
  return value.replace(/_/g, " ").replace(/\b\w/g, (segment) => segment.toUpperCase());
};

const getActionConfig = (action: ModerationActionType): ActionConfig =>
  ACTIONS.find((entry) => entry.value === action) ?? ACTIONS[0];

const getDurationFormState = (
  durationMinutes: number | null | undefined
): { value: string; unit: DurationUnit } => {
  if (
    typeof durationMinutes !== "number" ||
    !Number.isFinite(durationMinutes) ||
    durationMinutes <= 0
  ) {
    return { value: "1", unit: "hours" };
  }
  if (durationMinutes % (60 * 24) === 0) {
    return { value: String(durationMinutes / (60 * 24)), unit: "days" };
  }
  if (durationMinutes % 60 === 0) {
    return { value: String(durationMinutes / 60), unit: "hours" };
  }
  return { value: String(durationMinutes), unit: "minutes" };
};

const getStatusDisplay = (
  status: string
): {
  label: string;
  variant: "pending" | "picked-up" | "success" | "failed" | "skipped" | "expired" | "revoked" | "neutral";
} => {
  const normalized = status.trim().toLowerCase();
  if (["pending", "queued"].includes(normalized)) {
    return { label: "Pending", variant: "pending" };
  }
  if (["picked_up", "picked-up", "processing", "running"].includes(normalized)) {
    return { label: "Picked Up", variant: "picked-up" };
  }
  if (["succeeded", "completed", "delivered", "sent", "applied", "active"].includes(normalized)) {
    return { label: "Succeeded", variant: "success" };
  }
  if (["failed", "error", "denied", "rejected"].includes(normalized)) {
    return { label: "Failed", variant: "failed" };
  }
  if (normalized === "skipped") {
    return { label: "Skipped", variant: "skipped" };
  }
  if (normalized === "expired") {
    return { label: "Expired", variant: "expired" };
  }
  if (normalized === "revoked") {
    return { label: "Revoked", variant: "revoked" };
  }
  return {
    label: status.replace(/_/g, " ").replace(/\b\w/g, (segment) => segment.toUpperCase()),
    variant: "neutral",
  };
};

const formatTargetLabel = (
  targetUserId: number | null,
  targetDisplayName: string | null,
  targetUsername: string | null
): string => {
  if (targetUserId === null) {
    return targetDisplayName || targetUsername || "-";
  }
  const display = targetDisplayName || targetUsername || `User ${targetUserId}`;
  return `${display} (${targetUserId})`;
};

const formatModeratorLabel = (
  displayName: string | null,
  username: string | null,
  userId: number | null
): string => {
  const value = displayName || username;
  if (value) return value;
  if (userId !== null) return `User ${userId}`;
  return "-";
};

const formatServerLabel = (serverId: string | null, serverName: string | null): string => {
  if (serverName) return serverName;
  if (serverId) return shortenServerId(serverId);
  return "-";
};

const formatBanExpiry = (ban: ModerationBanRecord): string =>
  ban.permanent ? "Permanent" : formatDateTime(ban.expiresAt);

const getBanStateDisplay = (
  ban: ModerationBanRecord
): { label: string; variant: "failed" | "revoked" | "success" } => {
  if (ban.active) {
    return { label: "Active", variant: "failed" };
  }
  if (ban.revokedAt) {
    return { label: "Revoked", variant: "revoked" };
  }
  return { label: "Inactive", variant: "success" };
};

const getConfirmationMessage = (
  config: ActionConfig,
  targetSummary: string
): string | null => {
  if (config.confirmTone === "kick") {
    return `Kick ${targetSummary}?`;
  }
  if (config.confirmTone === "perm_ban") {
    return `Permanently ban ${targetSummary}?`;
  }
  if (config.confirmTone === "unban") {
    return `Unban ${targetSummary}?`;
  }
  return null;
};

const getMessageFieldLabel = (config: ActionConfig): string =>
  config.messageLabel || "Message";

const getMessageFieldPlaceholder = (config: ActionConfig): string =>
  config.messagePlaceholder || "Enter a message";

const getReasonFieldLabel = (config: ActionConfig): string =>
  config.reasonLabel || "Reason";

const getReasonFieldPlaceholder = (config: ActionConfig): string =>
  config.reasonPlaceholder || "Required moderation reason";

const getDurationMinutes = (value: string, unit: DurationUnit): number | null => {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) return null;
  if (unit === "minutes") return Math.round(parsed);
  if (unit === "hours") return Math.round(parsed * 60);
  return Math.round(parsed * 1440);
};

const getPendingCommandsCount = (commands: ModerationCommandRecord[]): number =>
  commands.filter((command) => !TERMINAL_STATUSES.has(command.status.trim().toLowerCase())).length;

const getActiveBansCount = (bans: ModerationBanRecord[]): number =>
  bans.filter((ban) => ban.active).length;

const flattenLivePlayers = (servers: Server[]): LiveTargetPlayer[] => {
  const items: LiveTargetPlayer[] = [];

  servers.forEach((server) => {
    server.players.forEach((player: Player) => {
      items.push({
        userId: player.userId,
        username: player.username,
        displayName: player.displayName,
        serverId: server.serverId,
        serverLabel: shortenServerId(server.serverId),
        role: player.role,
      });
    });
  });

  return items.sort((left, right) => {
    const leftName = `${left.displayName} ${left.username}`.toLowerCase();
    const rightName = `${right.displayName} ${right.username}`.toLowerCase();
    return leftName.localeCompare(rightName);
  });
};

type ModerationPageProps = {
  embedded?: boolean;
  preset?: StaffModerationPreset | null;
  presetToken?: string;
};

const ModerationPage: React.FC<ModerationPageProps> = ({
  embedded = false,
  preset = null,
  presetToken,
}) => {
  const { user } = useAuth();
  const gameSlug = useGameSlug();
  const permissions = user?.permissions;
  const mayAccessModeration = canAccessModeration(permissions);
  const maySubmitCommands = canSubmitModerationCommands(permissions);
  const mayViewHistory = canViewModerationHistory(permissions);
  const mayViewBans = canViewModerationBans(permissions);
  const mayRevokeBans = canRevokeModerationBans(permissions);

  const [action, setAction] = useState<ModerationActionType>("server_announcement");
  const [selectedServerId, setSelectedServerId] = useState("");
  const [playerSearch, setPlayerSearch] = useState("");
  const [userIdInput, setUserIdInput] = useState("");
  const [selectedLivePlayer, setSelectedLivePlayer] = useState<LiveTargetPlayer | null>(null);
  const [selectedDestinationUserId, setSelectedDestinationUserId] = useState("");
  const [selectedTeamName, setSelectedTeamName] = useState<string>(TEAM_OPTIONS[0]);
  const [message, setMessage] = useState("");
  const [reason, setReason] = useState("");
  const [durationValue, setDurationValue] = useState("1");
  const [durationUnit, setDurationUnit] = useState<DurationUnit>("hours");
  const [formError, setFormError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<ModerationFeedback | null>(null);
  const [commandToast, setCommandToast] = useState<CommandToast | null>(null);
  const [pendingBanId, setPendingBanId] = useState<string | null>(null);
  const [commandHistoryPage, setCommandHistoryPage] = useState(1);

  const deferredPlayerSearch = useDeferredValue(playerSearch);
  const currentAction = getActionConfig(action);
  const livePlayersQuery = useLivePlayers();
  const liveServers = useMemo(() => livePlayersQuery.data?.servers ?? [], [livePlayersQuery.data]);
  const livePlayerTargets = useMemo(() => flattenLivePlayers(liveServers), [liveServers]);
  const commandsQuery = useModerationCommandHistory(gameSlug, {
    enabled: mayViewHistory,
    limit: 200,
  });
  const bansQuery = useModerationBans(gameSlug, {
    enabled: mayViewBans,
    limit: 100,
  });
  const createCommand = useCreateModerationCommand(gameSlug);
  const revokeBan = useRevokeModerationBan(gameSlug);

  const commands = useMemo(() => commandsQuery.data ?? [], [commandsQuery.data]);
  const bans = useMemo(() => bansQuery.data ?? [], [bansQuery.data]);
  const selectedTargetUserId = useMemo(() => {
    const trimmed = userIdInput.trim();
    if (!trimmed) return null;
    const parsed = Number(trimmed);
    if (!Number.isInteger(parsed) || parsed <= 0) return null;
    return parsed;
  }, [userIdInput]);
  const { avatarUrl } = useAvatar(selectedTargetUserId);
  const resolvedSelectedLivePlayer =
    selectedLivePlayer && selectedLivePlayer.userId === selectedTargetUserId
      ? selectedLivePlayer
      : null;
  const targetUserIdForSubmit =
    currentAction.requiresLivePlayerSelection
      ? resolvedSelectedLivePlayer?.userId ?? null
      : selectedTargetUserId;
  const effectiveServerId = useMemo(() => {
    if (action === "global_announcement") return ALL_SERVERS_VALUE;
    return selectedServerId === ALL_SERVERS_VALUE ? "" : selectedServerId;
  }, [action, selectedServerId]);

  const filteredPlayers = useMemo(() => {
    const search = deferredPlayerSearch.trim().toLowerCase();
    const serverConstrainedPlayers =
      currentAction.requiresServer && effectiveServerId
        ? livePlayerTargets.filter((player) => player.serverId === effectiveServerId)
        : livePlayerTargets;

    if (!search) return serverConstrainedPlayers.slice(0, 12);

    return serverConstrainedPlayers
      .filter((player) => {
        const haystack =
          `${player.displayName} ${player.username} ${player.userId} ${player.serverLabel}`.toLowerCase();
        return haystack.includes(search);
      })
      .slice(0, 12);
  }, [currentAction.requiresServer, deferredPlayerSearch, effectiveServerId, livePlayerTargets]);
  const destinationPlayers = useMemo(() => {
    if (!currentAction.requiresDestinationPlayer) return [];
    if (!effectiveServerId || effectiveServerId === ALL_SERVERS_VALUE) return [];

    return livePlayerTargets.filter(
      (player) =>
        player.serverId === effectiveServerId &&
        player.userId !== targetUserIdForSubmit
    );
  }, [
    currentAction.requiresDestinationPlayer,
    effectiveServerId,
    livePlayerTargets,
    targetUserIdForSubmit,
  ]);
  const resolvedDestinationPlayer = useMemo(() => {
    const parsed = Number(selectedDestinationUserId);
    if (!Number.isInteger(parsed) || parsed <= 0) return null;
    return destinationPlayers.find((player) => player.userId === parsed) ?? null;
  }, [destinationPlayers, selectedDestinationUserId]);
  const commandHistoryPageCount = useMemo(
    () => Math.max(1, Math.ceil(commands.length / COMMAND_HISTORY_PAGE_SIZE)),
    [commands]
  );
  const activeCommandHistoryPage = Math.min(commandHistoryPage, commandHistoryPageCount);
  const pagedCommands = useMemo(() => {
    const startIndex = (activeCommandHistoryPage - 1) * COMMAND_HISTORY_PAGE_SIZE;
    return commands.slice(startIndex, startIndex + COMMAND_HISTORY_PAGE_SIZE);
  }, [activeCommandHistoryPage, commands]);

  const totalLivePlayers = useMemo(
    () => liveServers.reduce((count, server) => count + server.players.length, 0),
    [liveServers]
  );
  const pendingCommands = useMemo(() => getPendingCommandsCount(commands), [commands]);
  const activeBans = useMemo(() => getActiveBansCount(bans), [bans]);

  const selectedServerLabel = useMemo(() => {
    if (action === "global_announcement") return "All live servers";
    const server = liveServers.find((entry) => entry.serverId === effectiveServerId);
    return server ? shortenServerId(server.serverId) : "No server selected";
  }, [action, effectiveServerId, liveServers]);
  const isSubmittingCommand = createCommand.isPending;
  const isRevokingAnyBan = revokeBan.isPending;

  useEffect(() => {
    if (!commandToast || commandToast.tone === "pending") return undefined;
    const timeout = window.setTimeout(() => setCommandToast(null), 2800);
    return () => window.clearTimeout(timeout);
  }, [commandToast]);

  useEffect(() => {
    if (selectedTargetUserId === null) {
      setSelectedLivePlayer(null);
      return;
    }
    const matchedPlayer =
      livePlayerTargets.find(
        (player) =>
          player.userId === selectedTargetUserId &&
          (!effectiveServerId || player.serverId === effectiveServerId)
      ) ??
      livePlayerTargets.find((player) => player.userId === selectedTargetUserId) ??
      null;
    setSelectedLivePlayer((current) => {
      if (
        current?.userId === matchedPlayer?.userId &&
        current?.serverId === matchedPlayer?.serverId
      ) {
        return current;
      }
      return matchedPlayer;
    });
  }, [effectiveServerId, livePlayerTargets, selectedTargetUserId]);

  useEffect(() => {
    if (!preset || !presetToken) return;
    const nextAction = preset.action ?? "server_announcement";
    const nextDuration = getDurationFormState(preset.durationMinutes);
    setAction(nextAction);
    setSelectedServerId(preset.serverId ?? "");
    setPlayerSearch(
      preset.playerSearch?.trim() ||
        preset.targetUsername?.trim() ||
        ""
    );
    setUserIdInput(
      typeof preset.userId === "number" && Number.isFinite(preset.userId)
        ? String(preset.userId)
        : ""
    );
    setSelectedDestinationUserId(
      typeof preset.destinationUserId === "number" &&
        Number.isFinite(preset.destinationUserId)
        ? String(preset.destinationUserId)
        : ""
    );
    setSelectedTeamName(
      preset.teamName && TEAM_OPTIONS.includes(preset.teamName as (typeof TEAM_OPTIONS)[number])
        ? preset.teamName
        : TEAM_OPTIONS[0]
    );
    setMessage(preset.message?.trim() ?? "");
    setReason(preset.reason?.trim() ?? "");
    setDurationValue(nextDuration.value);
    setDurationUnit(nextDuration.unit);
    setFormError(null);
    setFeedback(null);
    setCommandToast(null);
    setCommandHistoryPage(1);
  }, [preset, presetToken]);

  const handleSelectLivePlayer = (player: LiveTargetPlayer) => {
    setSelectedLivePlayer(player);
    if (selectedDestinationUserId === String(player.userId)) {
      setSelectedDestinationUserId("");
    }
    setPlayerSearch(`${player.displayName} (@${player.username})`);
    setUserIdInput(String(player.userId));
    setFormError(null);
    setFeedback(null);
    setCommandToast(null);
    if (currentAction.requiresServer) {
      setSelectedServerId(player.serverId);
    }
  };

  const handleReset = () => {
    setPlayerSearch("");
    setUserIdInput("");
    setSelectedLivePlayer(null);
    setSelectedDestinationUserId("");
    setSelectedTeamName(TEAM_OPTIONS[0]);
    setMessage("");
    setReason("");
    setDurationValue("1");
    setDurationUnit("hours");
    setFormError(null);
    setFeedback(null);
    setCommandToast(null);
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isSubmittingCommand) return;

    setFormError(null);
    setCommandToast(null);

    if (!maySubmitCommands) {
      setFormError("You do not have permission to submit moderation commands.");
      return;
    }

    if (currentAction.requiresServer && liveServers.length === 0) {
      setFormError("No live servers are available for this server-targeted action.");
      return;
    }

    if (currentAction.requiresServer && (!effectiveServerId || effectiveServerId === ALL_SERVERS_VALUE)) {
      setFormError("Choose a live server before submitting this action.");
      return;
    }

    if (
      currentAction.requiresServer &&
      !liveServers.some((server) => server.serverId === effectiveServerId)
    ) {
      setFormError("The selected live server is no longer available. Choose another server.");
      return;
    }

    if (currentAction.requiresLivePlayerSelection && !resolvedSelectedLivePlayer) {
      setFormError("Select a live player from the list for this action.");
      return;
    }

    if (
      currentAction.requiresLivePlayerSelection &&
      currentAction.requiresServer &&
      resolvedSelectedLivePlayer &&
      effectiveServerId !== resolvedSelectedLivePlayer.serverId
    ) {
      setFormError(
        `Selected player is currently on ${resolvedSelectedLivePlayer.serverLabel}. Choose that server instead.`
      );
      return;
    }

    if (currentAction.requiresPlayer && targetUserIdForSubmit === null) {
      setFormError("Enter a valid Roblox user ID or choose a live player.");
      return;
    }

    if (currentAction.requiresDestinationPlayer && !resolvedDestinationPlayer) {
      setFormError("Choose a live destination player on the selected server.");
      return;
    }

    if (currentAction.requiresTeamSelection && selectedTeamName.trim().length === 0) {
      setFormError("Choose a destination team.");
      return;
    }

    if (currentAction.requiresMessage && message.trim().length === 0) {
      setFormError("Enter banner text, or use 'off' to clear the banner.");
      return;
    }

    if (currentAction.requiresReason && reason.trim().length === 0) {
      setFormError("Enter a reason for the action.");
      return;
    }

    const durationMinutes = currentAction.requiresDuration
      ? getDurationMinutes(durationValue, durationUnit)
      : null;

    if (currentAction.requiresDuration && durationMinutes === null) {
      setFormError("Enter a valid duration for the temporary ban.");
      return;
    }

    const targetSummary = currentAction.requiresPlayer
      ? formatTargetLabel(
          targetUserIdForSubmit,
          resolvedSelectedLivePlayer?.displayName ?? null,
          resolvedSelectedLivePlayer?.username ?? null
        )
      : action === "global_announcement"
        ? "all live servers"
        : selectedServerLabel;

    const confirmationMessage = getConfirmationMessage(currentAction, targetSummary);
    if (confirmationMessage && !window.confirm(confirmationMessage)) {
      return;
    }

    try {
      setCommandToast({
        tone: "pending",
        title: "Sending...",
        detail: `Dispatching ${currentAction.label.toLowerCase()} to the live moderation queue.`,
      });

      const response = await createCommand.mutateAsync({
        action,
        serverId:
          currentAction.requiresServer && effectiveServerId !== ALL_SERVERS_VALUE
            ? effectiveServerId
            : undefined,
        userId: currentAction.requiresPlayer ? targetUserIdForSubmit : undefined,
        targetUsername: resolvedSelectedLivePlayer?.username ?? undefined,
        destinationUserId: currentAction.requiresDestinationPlayer
          ? resolvedDestinationPlayer?.userId
          : undefined,
        destinationUsername: currentAction.requiresDestinationPlayer
          ? resolvedDestinationPlayer?.username
          : undefined,
        teamName: currentAction.requiresTeamSelection
          ? selectedTeamName.trim()
          : undefined,
        reason: currentAction.requiresReason ? reason.trim() : undefined,
        message: currentAction.requiresMessage ? message.trim() : undefined,
        durationMinutes: durationMinutes ?? undefined,
      });

      setCommandToast({
        tone: "success",
        title: "Successful",
        detail:
          response.message ??
          `${currentAction.label} was sent to the live moderation queue.`,
      });

      if (currentAction.requiresMessage) {
        setMessage("");
      }
      if (currentAction.requiresReason) {
        setReason("");
      }
      if (currentAction.requiresDuration) {
        setDurationValue("1");
        setDurationUnit("hours");
      }
    } catch (error) {
      setCommandToast({
        tone: "error",
        title: "Failed",
        detail:
          error instanceof Error
            ? error.message
            : "Failed to queue moderation command.",
      });
    }
  };

  const handleRevokeBan = async (ban: ModerationBanRecord) => {
    if (isRevokingAnyBan) return;

    const confirmed = window.confirm(
      `Revoke the ban for ${formatTargetLabel(
        ban.targetUserId,
        ban.targetDisplayName,
        ban.targetUsername
      )}?`
    );
    if (!confirmed) return;

    try {
      setFormError(null);
      setPendingBanId(ban.id);
      setFeedback({
        scope: "ban",
        tone: "info",
        message: "Revoking ban...",
      });
      await revokeBan.mutateAsync({ banId: ban.id });
      setFeedback({
        scope: "ban",
        tone: "success",
        message: "Ban revoked successfully.",
      });
    } catch (error) {
      setFeedback({
        scope: "ban",
        tone: "error",
        message: error instanceof Error ? error.message : "Failed to revoke ban.",
      });
    } finally {
      setPendingBanId(null);
    }
  };

  const accessDeniedContent = (
    <section className="panel">
      <div className="panel-header">
        <div>
          <p className="muted small">Moderation</p>
          <h2>Access denied</h2>
        </div>
      </div>
      <p className="muted">
        Backend moderation permissions are required to open the control center. The client hides the UI,
        but the backend must still enforce every command and revoke operation.
      </p>
    </section>
  );

  const commandHistorySection = mayViewHistory ? (
    <section className="panel">
      <div className="panel-header">
        <div>
          <p className="muted small">History</p>
          <h2>Moderation Command History</h2>
        </div>
        <button className="view-map" type="button" onClick={() => void commandsQuery.refetch()}>
          Refresh
        </button>
      </div>

      {commandsQuery.isLoading ? (
        <p className="muted">Loading moderation history...</p>
      ) : commandsQuery.error ? (
        <p className="mod-error">{commandsQuery.error.message}</p>
      ) : commands.length === 0 ? (
        <div className="moderation-empty">
          <p className="muted" style={{ margin: 0 }}>
            No moderation commands have been returned by the backend yet.
          </p>
        </div>
      ) : (
        <>
          <div className="moderation-table-wrap">
            <table className="moderation-table">
              <thead>
                <tr>
                  <th>Action</th>
                  <th>Target</th>
                  <th>Moderator</th>
                  <th>Server</th>
                  <th>Status</th>
                  <th>Requested</th>
                  <th>Result / Error</th>
                  <th>Ban State</th>
                </tr>
              </thead>
              <tbody>
                {pagedCommands.map((command) => (
                  <tr key={command.id}>
                    <td>
                      <strong>{formatActionLabel(command.action)}</strong>
                      {command.reason && <p className="muted small">{command.reason}</p>}
                      {command.message && <p className="muted small">{command.message}</p>}
                    </td>
                    <td>
                      {formatTargetLabel(
                        command.targetUserId,
                        command.targetDisplayName,
                        command.targetUsername
                      )}
                      {(command.destinationUserId !== null || command.destinationUsername) && (
                        <p className="muted small">
                          To{" "}
                          {formatTargetLabel(
                            command.destinationUserId,
                            null,
                            command.destinationUsername
                          )}
                        </p>
                      )}
                      {command.teamName && (
                        <p className="muted small">Team: {command.teamName}</p>
                      )}
                    </td>
                    <td>
                      {formatModeratorLabel(
                        command.moderatorDisplayName,
                        command.moderatorUsername,
                        command.moderatorUserId
                      )}
                    </td>
                    <td>{formatServerLabel(command.serverId, command.serverName)}</td>
                    <td>
                      <span
                        className={`moderation-status moderation-status--${getStatusDisplay(command.status).variant}`}
                      >
                        {getStatusDisplay(command.status).label}
                      </span>
                    </td>
                    <td>{formatDateTime(command.createdAt)}</td>
                    <td>
                      <div className="moderation-result-cell">
                        {command.result && (
                          <div className="moderation-result-line">
                            <span className="moderation-result-label">Result</span>
                            <span>{command.result}</span>
                          </div>
                        )}
                        {command.error && (
                          <div className="moderation-result-line">
                            <span className="moderation-result-label">Error</span>
                            <span className="moderation-result-value--error">{command.error}</span>
                          </div>
                        )}
                        {!command.result && !command.error && <span className="muted">-</span>}
                      </div>
                    </td>
                    <td>
                      {command.activeBan === null ? (
                        "-"
                      ) : (
                        <span
                          className={`moderation-status moderation-status--${
                            command.activeBan ? "failed" : "success"
                          }`}
                        >
                          {command.activeBan ? "Active" : "Inactive"}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="moderation-pagination">
            <span className="moderation-pagination-status">
              Showing{" "}
              {commands.length === 0
                ? 0
                : (activeCommandHistoryPage - 1) * COMMAND_HISTORY_PAGE_SIZE + 1}
              -
              {Math.min(
                activeCommandHistoryPage * COMMAND_HISTORY_PAGE_SIZE,
                commands.length
              )}{" "}
              of {commands.length}
            </span>
            <div className="moderation-pill-row">
              <span className="pill">
                Page {activeCommandHistoryPage} of {commandHistoryPageCount}
              </span>
              <button
                className="view-map"
                type="button"
                onClick={() =>
                  setCommandHistoryPage((page) => Math.max(1, page - 1))
                }
                disabled={activeCommandHistoryPage <= 1}
              >
                Previous
              </button>
              <button
                className="view-map"
                type="button"
                onClick={() =>
                  setCommandHistoryPage((page) =>
                    Math.min(commandHistoryPageCount, page + 1)
                  )
                }
                disabled={activeCommandHistoryPage >= commandHistoryPageCount}
              >
                Next
              </button>
            </div>
          </div>
        </>
      )}
    </section>
  ) : null;

  const bansSection = mayViewBans ? (
    <section className="panel">
      <div className="panel-header">
        <div>
          <p className="muted small">Bans</p>
          <h2>Active and Historical Bans</h2>
        </div>
        <button className="view-map" type="button" onClick={() => void bansQuery.refetch()}>
          Refresh
        </button>
      </div>

      {feedback?.scope === "ban" && (
        <p className={`moderation-feedback moderation-feedback--${feedback.tone}`}>
          {feedback.message}
        </p>
      )}

      {bansQuery.isLoading ? (
        <p className="muted">Loading bans...</p>
      ) : bansQuery.error ? (
        <p className="mod-error">{bansQuery.error.message}</p>
      ) : bans.length === 0 ? (
        <div className="moderation-empty">
          <p className="muted" style={{ margin: 0 }}>
            No bans were returned by the backend.
          </p>
        </div>
      ) : (
        <div className="moderation-table-wrap">
          <table className="moderation-table">
            <thead>
              <tr>
                <th>Target User</th>
                <th>Reason</th>
                <th>Issued By</th>
                <th>Issued At</th>
                <th>Expires / Revoked</th>
                <th>State</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {bans.map((ban) => (
                <tr key={ban.id}>
                  <td>
                    {formatTargetLabel(ban.targetUserId, ban.targetDisplayName, ban.targetUsername)}
                    {ban.serverId && (
                      <p className="muted small">{formatServerLabel(ban.serverId, ban.serverName)}</p>
                    )}
                  </td>
                  <td>{ban.reason || "-"}</td>
                  <td>
                    {formatModeratorLabel(
                      ban.issuedByDisplayName,
                      ban.issuedByUsername,
                      ban.issuedByUserId
                    )}
                  </td>
                  <td>{formatDateTime(ban.issuedAt)}</td>
                  <td>
                    <div className="moderation-result-cell">
                      <span>{formatBanExpiry(ban)}</span>
                      {ban.revokedAt && (
                        <div className="moderation-result-line">
                          <span className="moderation-result-label">Revoked</span>
                          <span>{formatDateTime(ban.revokedAt)}</span>
                        </div>
                      )}
                    </div>
                  </td>
                  <td>
                    <span
                      className={`moderation-status moderation-status--${getBanStateDisplay(ban).variant}`}
                    >
                      {getBanStateDisplay(ban).label}
                    </span>
                  </td>
                  <td>
                    {ban.active && mayRevokeBans ? (
                      <button
                        className="view-map"
                        type="button"
                        onClick={() => void handleRevokeBan(ban)}
                        disabled={isRevokingAnyBan || isSubmittingCommand}
                      >
                        {pendingBanId === ban.id ? "Revoking..." : "Revoke"}
                      </button>
                    ) : !ban.active ? (
                      <span className="muted small">Already inactive</span>
                    ) : (
                      <span className="muted small">No revoke permission</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  ) : null;

  const content = (
    <div className="moderation-page">
      {!mayAccessModeration ? (
        accessDeniedContent
      ) : (
        <>
          <section className="stats">
              <div className="stat-card">
                <div className="stat-indicator" style={{ background: "var(--accent-blue)" }} />
                <div>
                  <p className="muted small">Live Servers</p>
                  <p className="stat-value">{liveServers.length}</p>
                </div>
              </div>
              <div className="stat-card">
                <div className="stat-indicator" style={{ background: "var(--accent-green)" }} />
                <div>
                  <p className="muted small">Live Players</p>
                  <p className="stat-value">{totalLivePlayers}</p>
                </div>
              </div>
              <div className="stat-card">
                <div className="stat-indicator" style={{ background: "var(--accent-purple)" }} />
                <div>
                  <p className="muted small">Queued / Active Commands</p>
                  <p className="stat-value">{pendingCommands}</p>
                </div>
              </div>
              <div className="stat-card">
                <div className="stat-indicator" style={{ background: "#ef4444" }} />
                <div>
                  <p className="muted small">Active Bans</p>
                  <p className="stat-value">{activeBans}</p>
                </div>
              </div>
            </section>

            <section className="panel moderation-command-panel">
              <div className="panel-header">
                <div>
                  <p className="muted small">Control Surface</p>
                  <h2>Queue Moderation Command</h2>
                  <p className="muted">
                    Submit actions to the backend. Live servers poll and execute; history and ban state stay backend-authoritative.
                  </p>
                </div>
              </div>

              {commandToast && (
                <div className="moderation-toast-layer" aria-live="polite" aria-atomic="true">
                  <div
                    className={`moderation-toast-card moderation-toast-card--${commandToast.tone}`}
                    role="status"
                  >
                    <span
                      className={`moderation-toast-indicator moderation-toast-indicator--${commandToast.tone}`}
                      aria-hidden="true"
                    />
                    <div className="moderation-toast-copy">
                      <span className="moderation-toast-title">{commandToast.title}</span>
                      <span className="moderation-toast-detail">{commandToast.detail}</span>
                    </div>
                  </div>
                </div>
              )}

              <div className="moderation-grid">
                <form className="moderation-form" onSubmit={handleSubmit}>
                  <div className="moderation-two-up">
                    <div className="moderation-field">
                      <label htmlFor="moderation-action">Action Type</label>
                      <select
                        id="moderation-action"
                        value={action}
                        onChange={(event) => {
                          const nextAction = event.target.value as ModerationActionType;
                          const nextConfig = getActionConfig(nextAction);
                          setAction(nextAction);
                          setFormError(null);
                          setFeedback(null);
                          setCommandToast(null);
                          setCommandHistoryPage(1);
                          if (!nextConfig.requiresDestinationPlayer) {
                            setSelectedDestinationUserId("");
                          }
                          if (!nextConfig.requiresTeamSelection) {
                            setSelectedTeamName(TEAM_OPTIONS[0]);
                          }
                          if (nextConfig.requiresLivePlayerSelection && !resolvedSelectedLivePlayer) {
                            setUserIdInput("");
                          }
                        }}
                        disabled={isSubmittingCommand}
                      >
                        {ACTIONS.map((entry) => (
                          <option key={entry.value} value={entry.value}>
                            {entry.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    {(currentAction.requiresServer || action === "global_announcement") && (
                      <div className="moderation-field">
                        <label htmlFor="moderation-server">Target Server</label>
                        <select
                          id="moderation-server"
                          value={action === "global_announcement" ? ALL_SERVERS_VALUE : effectiveServerId}
                          onChange={(event) => setSelectedServerId(event.target.value)}
                          disabled={isSubmittingCommand || action === "global_announcement" || liveServers.length === 0}
                        >
                          {action === "global_announcement" ? (
                            <option value={ALL_SERVERS_VALUE}>All live servers</option>
                          ) : (
                            <>
                              <option value="">Select a live server</option>
                              {liveServers.map((server) => (
                                <option key={server.serverId} value={server.serverId}>
                                  {shortenServerId(server.serverId)} ({server.players.length} players)
                                </option>
                              ))}
                            </>
                          )}
                        </select>
                      </div>
                    )}
                  </div>

                  <p className="muted moderation-help">{currentAction.description}</p>
                  <p className="muted moderation-help">{currentAction.targetHelp}</p>

                  {currentAction.requiresPlayer && (
                    <>
                      <div className="moderation-two-up">
                        <div className="moderation-field">
                          <label htmlFor="moderation-player-search">Live Player Search</label>
                          <input
                            id="moderation-player-search"
                            type="text"
                            value={playerSearch}
                            onChange={(event) => setPlayerSearch(event.target.value)}
                            placeholder="Search live players by name or user ID"
                            disabled={isSubmittingCommand}
                          />
                        </div>
                        <div className="moderation-field">
                          <label htmlFor="moderation-user-id">
                            {currentAction.allowsManualUserId ? "Target User ID" : "Selected User ID"}
                          </label>
                          <input
                            id="moderation-user-id"
                            type="text"
                            inputMode="numeric"
                            value={userIdInput}
                            onChange={(event) => setUserIdInput(event.target.value.replace(/[^\d]/g, ""))}
                            placeholder={
                              currentAction.allowsManualUserId
                                ? "Roblox user ID"
                                : "Choose a live player to fill this"
                            }
                            disabled={isSubmittingCommand || !currentAction.allowsManualUserId}
                            readOnly={!currentAction.allowsManualUserId}
                          />
                        </div>
                      </div>

                      {filteredPlayers.length > 0 ? (
                        <div className="moderation-player-results">
                          {filteredPlayers.map((player) => (
                            <button
                              key={`${player.serverId}:${player.userId}`}
                              type="button"
                              className="moderation-player-option"
                              onClick={() => handleSelectLivePlayer(player)}
                              disabled={isSubmittingCommand}
                            >
                              <span>
                                <strong>{player.displayName}</strong>{" "}
                                <span className="muted">@{player.username}</span>
                              </span>
                              <span className="pill">
                                {player.serverLabel} - {player.role || "Unknown role"}
                              </span>
                            </button>
                          ))}
                        </div>
                      ) : (
                        <div className="moderation-empty">
                          <p className="muted" style={{ margin: 0 }}>
                            {livePlayerTargets.length === 0
                              ? "No live players are available right now."
                              : "No live players match the current search or server filter."}
                          </p>
                        </div>
                      )}
                    </>
                  )}

                  {currentAction.requiresDestinationPlayer && (
                    <div className="moderation-field">
                      <label htmlFor="moderation-destination-player">Destination Player</label>
                      <select
                        id="moderation-destination-player"
                        value={selectedDestinationUserId}
                        onChange={(event) => setSelectedDestinationUserId(event.target.value)}
                        disabled={
                          isSubmittingCommand ||
                          !effectiveServerId ||
                          destinationPlayers.length === 0
                        }
                      >
                        <option value="">
                          {effectiveServerId
                            ? "Select a destination player"
                            : "Choose a live server first"}
                        </option>
                        {destinationPlayers.map((player) => (
                          <option key={`${player.serverId}:${player.userId}`} value={player.userId}>
                            {player.displayName} (@{player.username})
                          </option>
                        ))}
                      </select>
                      <p className="muted moderation-help">
                        {destinationPlayers.length > 0
                          ? "Only players on the selected server can be used as teleport destinations."
                          : "No other live players are currently available on this server."}
                      </p>
                    </div>
                  )}

                  {currentAction.requiresTeamSelection && (
                    <div className="moderation-field">
                      <label htmlFor="moderation-team-name">Destination Team</label>
                      <select
                        id="moderation-team-name"
                        value={selectedTeamName}
                        onChange={(event) => setSelectedTeamName(event.target.value)}
                        disabled={isSubmittingCommand}
                      >
                        {TEAM_OPTIONS.map((teamName) => (
                          <option key={teamName} value={teamName}>
                            {teamName}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  {currentAction.requiresMessage && (
                    <div className="moderation-field">
                      <label htmlFor="moderation-message">
                        {getMessageFieldLabel(currentAction)}
                      </label>
                      <textarea
                        id="moderation-message"
                        value={message}
                        onChange={(event) => setMessage(event.target.value)}
                        placeholder={getMessageFieldPlaceholder(currentAction)}
                        disabled={isSubmittingCommand}
                      />
                    </div>
                  )}

                  {currentAction.requiresReason && (
                    <div className="moderation-field">
                      <label htmlFor="moderation-reason">
                        {getReasonFieldLabel(currentAction)}
                      </label>
                      <textarea
                        id="moderation-reason"
                        value={reason}
                        onChange={(event) => setReason(event.target.value)}
                        placeholder={getReasonFieldPlaceholder(currentAction)}
                        disabled={isSubmittingCommand}
                      />
                    </div>
                  )}

                  {currentAction.requiresDuration && (
                    <div className="moderation-two-up">
                      <div className="moderation-field">
                        <label htmlFor="moderation-duration-value">Ban Duration</label>
                        <input
                          id="moderation-duration-value"
                          type="number"
                          min="1"
                          step="1"
                          value={durationValue}
                          onChange={(event) => setDurationValue(event.target.value)}
                          disabled={isSubmittingCommand}
                        />
                      </div>
                      <div className="moderation-field">
                        <label htmlFor="moderation-duration-unit">Duration Unit</label>
                        <select
                          id="moderation-duration-unit"
                          value={durationUnit}
                          onChange={(event) => setDurationUnit(event.target.value as DurationUnit)}
                          disabled={isSubmittingCommand}
                        >
                          <option value="minutes">Minutes</option>
                          <option value="hours">Hours</option>
                          <option value="days">Days</option>
                        </select>
                      </div>
                    </div>
                  )}

                  {formError && (
                    <p className="mod-error" role="alert">
                      {formError}
                    </p>
                  )}

                  <div className="moderation-form-actions">
                    <button className="view-map" type="button" onClick={handleReset} disabled={isSubmittingCommand}>
                      Reset
                    </button>
                    <button
                      className="join-button"
                      type="submit"
                      disabled={!maySubmitCommands || isSubmittingCommand || isRevokingAnyBan}
                    >
                      {isSubmittingCommand ? "Queueing..." : currentAction.submitLabel}
                    </button>
                  </div>
                </form>

                <aside className="moderation-sidecard">
                  <div>
                    <p className="muted small">Current Target</p>
                    <div className="moderation-preview">
                      <Avatar src={avatarUrl} alt="Moderation target avatar" className="avatar" />
                      <div>
                        <strong>
                          {resolvedSelectedLivePlayer?.displayName ??
                            (selectedTargetUserId !== null ? `User ${selectedTargetUserId}` : "No player selected")}
                        </strong>
                        <p className="muted small">
                          {resolvedSelectedLivePlayer
                            ? `@${resolvedSelectedLivePlayer.username} - ${resolvedSelectedLivePlayer.serverLabel}`
                            : selectedTargetUserId !== null
                              ? "Manual or offline user ID target"
                              : "Choose a live player or enter a Roblox user ID."}
                        </p>
                      </div>
                    </div>
                  </div>

                  <div>
                    <p className="muted small">Routing Summary</p>
                    <div className="moderation-pill-row">
                      <span className="pill">Game {gameSlug.toUpperCase()}</span>
                      <span className="pill">{formatActionLabel(action)}</span>
                      {(currentAction.requiresServer || action === "global_announcement") && (
                        <span className="pill">{selectedServerLabel}</span>
                      )}
                      {selectedTargetUserId !== null && <span className="pill">User {selectedTargetUserId}</span>}
                      {resolvedDestinationPlayer && (
                        <span className="pill">To User {resolvedDestinationPlayer.userId}</span>
                      )}
                      {currentAction.requiresTeamSelection && (
                        <span className="pill">Team {selectedTeamName}</span>
                      )}
                    </div>
                  </div>

                  <div>
                    <p className="muted small">Permissions</p>
                    <div className="moderation-pill-row">
                      <span className="pill">{maySubmitCommands ? "Can submit commands" : "Read only"}</span>
                      <span className="pill">{mayViewHistory ? "Can view history" : "History hidden"}</span>
                      <span className="pill">{mayViewBans ? "Can view bans" : "Bans hidden"}</span>
                      <span className="pill">{mayRevokeBans ? "Can revoke bans" : "Cannot revoke bans"}</span>
                    </div>
                  </div>

                  <div>
                    <p className="muted small">Live Feed</p>
                    <p className="muted">
                      {livePlayersQuery.error
                        ? `Live roster unavailable: ${livePlayersQuery.error}`
                        : `${liveServers.length} live servers and ${totalLivePlayers} live players available for targeting.`}
                    </p>
                  </div>
                </aside>
              </div>
            </section>

          {commandHistorySection}
          {bansSection}
        </>
      )}
    </div>
  );

  if (embedded) {
    return content;
  }

  return (
    <AppShell
      headerProps={{
        activeTab: "moderation",
        showLiveDot: true,
        liveLabel: livePlayersQuery.loading ? "Syncing" : "Live",
        title: "Moderation Control Center",
      }}
      styles={`${globalStyles}\n${moderationStyles}`}
    >
      {content}
    </AppShell>
  );
};

export default ModerationPage;
