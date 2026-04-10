import React, { useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useAuth } from "../../AuthGate";
import { useGameSlug } from "../../GameContext";
import { useLivePlayers } from "../../hooks/useLivePlayers";
import { useModerationCommandSubmit } from "../../hooks/useModerationCommandSubmit";
import { useNotification } from "../../NotificationCenter";
import type { ModActionPlayer } from "./ModActionButton";

const TEAM_OPTIONS = ["Passenger", "Bus Operator", "Transit Police"] as const;

type ModActionModalProps = {
  isOpen: boolean;
  onClose: () => void;
  player: ModActionPlayer;
  serverId: string;
};

type QuickAction =
  | "kick_player"
  | "warn_player"
  | "respawn_player"
  | "freeze_player"
  | "jail_player"
  | "unjail_player"
  | "temp_ban_player"
  | "perm_ban_player";

const QUICK_ACTION_LABELS: Record<QuickAction, string> = {
  kick_player: "Kick",
  warn_player: "Warn",
  respawn_player: "Respawn",
  freeze_player: "Freeze",
  jail_player: "Jail",
  unjail_player: "Unjail",
  temp_ban_player: "Temp Ban",
  perm_ban_player: "Permanent Ban",
};

export const ModActionModal: React.FC<ModActionModalProps> = ({
  isOpen,
  onClose,
  player,
  serverId,
}) => {
  const { user } = useAuth();
  const gameSlug = useGameSlug();
  const notification = useNotification();
  const { data: livePlayersData } = useLivePlayers();
  const { submitCommand, isSubmitting } = useModerationCommandSubmit(gameSlug);
  const [reason, setReason] = useState("");
  const [message, setMessage] = useState("");
  const [announcementMessage, setAnnouncementMessage] = useState("");
  const [durationMinutes, setDurationMinutes] = useState("60");
  const [destinationUserId, setDestinationUserId] = useState("");
  const [teamName, setTeamName] = useState<string>(TEAM_OPTIONS[0]);

  const canModerate = !!user?.permissions?.canModerate;
  const serverPlayers = useMemo(() => {
    const server = livePlayersData?.servers?.find((entry) => entry.serverId === serverId);
    return (server?.players ?? []).filter((entry) => entry.userId !== player.userId);
  }, [livePlayersData?.servers, player.userId, serverId]);

  if (!isOpen || !canModerate) return null;

  const closeAfterSuccess = () => {
    onClose();
  };

  const submitQuickAction = async (action: QuickAction) => {
    if (
      (action === "kick_player" ||
        action === "warn_player" ||
        action === "temp_ban_player" ||
        action === "perm_ban_player") &&
      reason.trim().length === 0
    ) {
      notification.show({
        tone: "error",
        title: "Failed",
        message: "A reason is required for this action.",
      });
      return;
    }

    if (action === "temp_ban_player") {
      const parsedMinutes = Number(durationMinutes);
      if (!Number.isFinite(parsedMinutes) || parsedMinutes <= 0) {
        notification.show({
          tone: "error",
          title: "Failed",
          message: "Temp ban duration must be a positive number of minutes.",
        });
        return;
      }
    }

    try {
      await submitCommand({
        action,
        serverId,
        userId: player.userId,
        targetUsername: player.username,
        reason:
          action === "respawn_player" ||
          action === "freeze_player" ||
          action === "jail_player" ||
          action === "unjail_player"
            ? undefined
            : reason.trim(),
        durationMinutes:
          action === "temp_ban_player" ? Number(durationMinutes) : undefined,
      }, {
        pendingMessage: `Waiting for ${QUICK_ACTION_LABELS[action].toLowerCase()} to finish for ${player.displayName || player.username}.`,
        successMessage: () =>
          `${QUICK_ACTION_LABELS[action]} succeeded for ${player.displayName || player.username}.`,
        failureMessage: (_command, error) =>
          error?.message ??
          `Failed to queue ${QUICK_ACTION_LABELS[action].toLowerCase()}.`,
      });
      closeAfterSuccess();
    } catch {
      return;
    }
  };

  const submitMessageAction = async (action: "private_message_player" | "alert_player") => {
    if (message.trim().length === 0) {
      notification.show({
        tone: "error",
        title: "Failed",
        message: "A message is required for this action.",
      });
      return;
    }

    try {
      await submitCommand({
        action,
        serverId,
        userId: player.userId,
        targetUsername: player.username,
        message: message.trim(),
      }, {
        pendingMessage: `Waiting for ${action === "private_message_player" ? "private message" : "alert"} to reach ${player.displayName || player.username}.`,
        successMessage: () =>
          `${action === "private_message_player" ? "Private message" : "Alert"} succeeded for ${player.displayName || player.username}.`,
        failureMessage: (_command, error) =>
          error?.message ??
          `Failed to queue ${action === "private_message_player" ? "private message" : "alert"}.`,
      });
      closeAfterSuccess();
    } catch {
      return;
    }
  };

  const submitTeleport = async () => {
    const parsedDestinationUserId = Number(destinationUserId);
    const destinationPlayer = serverPlayers.find((entry) => entry.userId === parsedDestinationUserId);

    if (!destinationPlayer) {
      notification.show({
        tone: "error",
        title: "Failed",
        message: "Choose a live destination player on this server.",
      });
      return;
    }

    try {
      await submitCommand({
        action: "teleport_player",
        serverId,
        userId: player.userId,
        targetUsername: player.username,
        destinationUserId: destinationPlayer.userId,
        destinationUsername: destinationPlayer.username,
      }, {
        pendingMessage: `Waiting for teleport to finish for ${player.displayName || player.username}.`,
        successMessage: () =>
          `${player.displayName || player.username} was teleported to ${destinationPlayer.displayName || destinationPlayer.username}.`,
        failureMessage: (_command, error) =>
          error?.message ?? "Failed to queue teleport.",
      });
      closeAfterSuccess();
    } catch {
      return;
    }
  };

  const submitTeamChange = async () => {
    try {
      await submitCommand({
        action: "set_team_player",
        serverId,
        userId: player.userId,
        targetUsername: player.username,
        teamName,
      }, {
        pendingMessage: `Waiting for team change to finish for ${player.displayName || player.username}.`,
        successMessage: () =>
          `${player.displayName || player.username} was moved to ${teamName}.`,
        failureMessage: (_command, error) =>
          error?.message ?? "Failed to queue team change.",
      });
      closeAfterSuccess();
    } catch {
      return;
    }
  };

  const submitAnnouncement = async (
    action: "server_announcement" | "global_announcement"
  ) => {
    if (announcementMessage.trim().length === 0) {
      notification.show({
        tone: "error",
        title: "Failed",
        message: "An announcement message is required.",
      });
      return;
    }

    try {
      await submitCommand(
        {
          action,
          serverId: action === "server_announcement" ? serverId : undefined,
          message: announcementMessage.trim(),
        },
        {
          pendingMessage:
            action === "server_announcement"
              ? `Waiting for the server announcement to finish for ${serverId}.`
              : "Waiting for the global announcement to finish.",
          successMessage: () =>
            action === "server_announcement"
              ? "Server announcement updated."
              : "Global announcement updated.",
          failureMessage: (_command, error) =>
            error?.message ??
            `Failed to queue ${action === "server_announcement" ? "server" : "global"} announcement.`,
        }
      );
      closeAfterSuccess();
    } catch {
      return;
    }
  };

  const buttonDisabled = isSubmitting;

  const modalContent = (
    <div className="mod-modal-overlay" onClick={onClose}>
      <div
        className="mod-modal mod-modal--wide"
        onClick={(event) => {
          event.stopPropagation();
        }}
        role="dialog"
        aria-modal="true"
        aria-labelledby="player-moderation-title"
      >
        <div className="mod-modal-header">
          <div>
            <p className="muted small" style={{ margin: 0 }}>
              Moderation tools
            </p>
            <h3 id="player-moderation-title" style={{ margin: "4px 0 0 0" }}>
              {player.username}
              {player.displayName ? ` (${player.displayName})` : ""}
            </h3>
            <p className="muted small" style={{ marginTop: 4 }}>
              Server: {serverId}
            </p>
          </div>
          <button className="mod-close" onClick={onClose} type="button" aria-label="Close moderation modal">
            ×
          </button>
        </div>

        <div className="mod-message">
          <span className="muted small">Reason</span>
          <textarea
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            placeholder="Required for kick, warn, and bans"
            rows={3}
          />
        </div>

        <div className="mod-actions mod-actions--quad">
          {(
            [
              "kick_player",
              "warn_player",
              "respawn_player",
              "freeze_player",
              "jail_player",
              "unjail_player",
              "temp_ban_player",
              "perm_ban_player",
            ] as QuickAction[]
          ).map((action) => (
            <button
              key={action}
              type="button"
              onClick={() => void submitQuickAction(action)}
              disabled={buttonDisabled}
            >
              {isSubmitting ? "Queueing..." : QUICK_ACTION_LABELS[action]}
            </button>
          ))}
        </div>

        <div className="mod-message mod-message--group">
          <span className="muted small">Player Message / Alert</span>
          <textarea
            value={message}
            onChange={(event) => setMessage(event.target.value)}
            placeholder={`Message to send to ${player.displayName || player.username}`}
            rows={3}
          />
          <div className="mod-actions mod-actions--pair">
            <button
              type="button"
              onClick={() => void submitMessageAction("private_message_player")}
              disabled={buttonDisabled}
            >
              Private Message
            </button>
            <button
              type="button"
              onClick={() => void submitMessageAction("alert_player")}
              disabled={buttonDisabled}
            >
              Alert
            </button>
          </div>
        </div>

        <div className="mod-message mod-message--group">
          <span className="muted small">Announcements</span>
          <textarea
            value={announcementMessage}
            onChange={(event) => setAnnouncementMessage(event.target.value)}
            placeholder="Announcement text for this server or all live servers"
            rows={3}
          />
          <div className="mod-actions mod-actions--pair">
            <button
              type="button"
              onClick={() => void submitAnnouncement("server_announcement")}
              disabled={buttonDisabled}
            >
              Server Announcement
            </button>
            <button
              type="button"
              onClick={() => void submitAnnouncement("global_announcement")}
              disabled={buttonDisabled}
            >
              Global Announcement
            </button>
          </div>
        </div>

        <div className="mod-message mod-message--group">
          <span className="muted small">Teleport To Player</span>
          <select
            className="mod-control"
            value={destinationUserId}
            onChange={(event) => setDestinationUserId(event.target.value)}
            disabled={buttonDisabled || serverPlayers.length === 0}
          >
            <option value="">Select destination player</option>
            {serverPlayers.map((entry) => (
              <option key={entry.userId} value={entry.userId}>
                {entry.displayName} (@{entry.username})
              </option>
            ))}
          </select>
          <div className="mod-actions mod-actions--single">
            <button type="button" onClick={() => void submitTeleport()} disabled={buttonDisabled}>
              Teleport Player
            </button>
          </div>
        </div>

        <div className="mod-split-grid">
          <div className="mod-message mod-message--group">
            <span className="muted small">Change Team</span>
            <div className="mod-inline-controls">
              <select
                className="mod-control"
                value={teamName}
                onChange={(event) => setTeamName(event.target.value)}
                disabled={buttonDisabled}
              >
                {TEAM_OPTIONS.map((entry) => (
                  <option key={entry} value={entry}>
                    {entry}
                  </option>
                ))}
              </select>
              <button type="button" onClick={() => void submitTeamChange()} disabled={buttonDisabled}>
                Change Team
              </button>
            </div>
          </div>

          <div className="mod-message mod-message--group">
            <span className="muted small">Temp Ban Duration</span>
            <div className="mod-inline-controls">
              <input
                className="mod-control"
                type="number"
                min="1"
                step="1"
                value={durationMinutes}
                onChange={(event) => setDurationMinutes(event.target.value)}
                placeholder="Minutes"
                disabled={buttonDisabled}
              />
              <span className="pill mod-pill">Minutes</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );

  if (typeof document === "undefined") {
    return modalContent;
  }

  return createPortal(modalContent, document.body);
};
