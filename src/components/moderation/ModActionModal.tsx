import React, { useMemo, useState } from "react";
import { useAuth } from "../../AuthGate";
import { useGameSlug } from "../../GameContext";
import { useLivePlayers } from "../../hooks/useLivePlayers";
import { useCreateModerationCommand } from "../../hooks/useModerationControl";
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
  const createCommand = useCreateModerationCommand(gameSlug);
  const [reason, setReason] = useState("");
  const [message, setMessage] = useState("");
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

    let pendingId: number | null = null;
    try {
      pendingId = notification.show({
        tone: "pending",
        title: "Sending...",
        message: `Sending ${QUICK_ACTION_LABELS[action].toLowerCase()} for ${player.displayName || player.username}.`,
        durationMs: null,
      });
      await createCommand.mutateAsync({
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
      });
      notification.dismiss(pendingId);
      notification.show({
        tone: "success",
        title: "Successful",
        message: `${QUICK_ACTION_LABELS[action]} sent for ${player.displayName || player.username}.`,
      });
      closeAfterSuccess();
    } catch (submitError) {
      if (pendingId !== null) notification.dismiss(pendingId);
      notification.show({
        tone: "error",
        title: "Failed",
        message:
          submitError instanceof Error
            ? submitError.message
            : `Failed to queue ${QUICK_ACTION_LABELS[action].toLowerCase()}.`,
      });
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

    let pendingId: number | null = null;
    try {
      pendingId = notification.show({
        tone: "pending",
        title: "Sending...",
        message: `Sending ${action === "private_message_player" ? "private message" : "alert"} for ${player.displayName || player.username}.`,
        durationMs: null,
      });
      await createCommand.mutateAsync({
        action,
        serverId,
        userId: player.userId,
        targetUsername: player.username,
        message: message.trim(),
      });
      notification.dismiss(pendingId);
      notification.show({
        tone: "success",
        title: "Successful",
        message: `${action === "private_message_player" ? "Private message" : "Alert"} sent for ${player.displayName || player.username}.`,
      });
      closeAfterSuccess();
    } catch (submitError) {
      if (pendingId !== null) notification.dismiss(pendingId);
      notification.show({
        tone: "error",
        title: "Failed",
        message:
          submitError instanceof Error
            ? submitError.message
            : `Failed to queue ${action === "private_message_player" ? "private message" : "alert"}.`,
      });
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

    let pendingId: number | null = null;
    try {
      pendingId = notification.show({
        tone: "pending",
        title: "Sending...",
        message: `Teleporting ${player.displayName || player.username}.`,
        durationMs: null,
      });
      await createCommand.mutateAsync({
        action: "teleport_player",
        serverId,
        userId: player.userId,
        targetUsername: player.username,
        destinationUserId: destinationPlayer.userId,
        destinationUsername: destinationPlayer.username,
      });
      notification.dismiss(pendingId);
      notification.show({
        tone: "success",
        title: "Successful",
        message: `${player.displayName || player.username} will be teleported to ${destinationPlayer.displayName || destinationPlayer.username}.`,
      });
      closeAfterSuccess();
    } catch (submitError) {
      if (pendingId !== null) notification.dismiss(pendingId);
      notification.show({
        tone: "error",
        title: "Failed",
        message:
          submitError instanceof Error
            ? submitError.message
            : "Failed to queue teleport.",
      });
    }
  };

  const submitTeamChange = async () => {
    let pendingId: number | null = null;
    try {
      pendingId = notification.show({
        tone: "pending",
        title: "Sending...",
        message: `Sending team change for ${player.displayName || player.username}.`,
        durationMs: null,
      });
      await createCommand.mutateAsync({
        action: "set_team_player",
        serverId,
        userId: player.userId,
        targetUsername: player.username,
        teamName,
      });
      notification.dismiss(pendingId);
      notification.show({
        tone: "success",
        title: "Successful",
        message: `${player.displayName || player.username} will be moved to ${teamName}.`,
      });
      closeAfterSuccess();
    } catch (submitError) {
      if (pendingId !== null) notification.dismiss(pendingId);
      notification.show({
        tone: "error",
        title: "Failed",
        message:
          submitError instanceof Error
            ? submitError.message
            : "Failed to queue team change.",
      });
    }
  };

  const buttonDisabled = createCommand.isPending;

  return (
    <div className="mod-modal-overlay" onClick={onClose}>
      <div
        className="mod-modal"
        onClick={(event) => {
          event.stopPropagation();
        }}
      >
        <div className="mod-modal-header">
          <div>
            <p className="muted small" style={{ margin: 0 }}>
              Moderation tools
            </p>
            <h3 style={{ margin: "4px 0 0 0" }}>
              {player.username}
              {player.displayName ? ` (${player.displayName})` : ""}
            </h3>
            <p className="muted small" style={{ marginTop: 4 }}>
              Server: {serverId}
            </p>
          </div>
          <button className="mod-close" onClick={onClose} type="button" aria-label="Close moderation modal">
            x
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

        <div className="mod-actions" style={{ gridTemplateColumns: "repeat(4, minmax(0, 1fr))" }}>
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
              {createCommand.isPending ? "Queueing..." : QUICK_ACTION_LABELS[action]}
            </button>
          ))}
        </div>

        <div className="mod-message">
          <span className="muted small">Player Message / Alert</span>
          <textarea
            value={message}
            onChange={(event) => setMessage(event.target.value)}
            placeholder={`Message to send to ${player.displayName || player.username}`}
            rows={3}
          />
          <div className="mod-actions" style={{ gridTemplateColumns: "repeat(2, minmax(0, 1fr))", marginTop: 10 }}>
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

        <div className="mod-message">
          <span className="muted small">Teleport To Player</span>
          <select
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
          <div className="mod-actions" style={{ gridTemplateColumns: "1fr", marginTop: 10 }}>
            <button type="button" onClick={() => void submitTeleport()} disabled={buttonDisabled}>
              Teleport Player
            </button>
          </div>
        </div>

        <div className="mod-actions" style={{ gridTemplateColumns: "minmax(0, 1fr) auto" }}>
          <select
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

        <div className="mod-actions" style={{ gridTemplateColumns: "minmax(0, 1fr) auto" }}>
          <input
            type="number"
            min="1"
            step="1"
            value={durationMinutes}
            onChange={(event) => setDurationMinutes(event.target.value)}
            placeholder="Minutes"
            disabled={buttonDisabled}
          />
          <span className="pill" style={{ alignSelf: "center" }}>
            Temp ban minutes
          </span>
        </div>
      </div>
    </div>
  );
};
