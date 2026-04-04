import React, { useState } from "react";
import { useGameSlug } from "../GameContext";
import { useCreateModerationCommand } from "../hooks/useModerationControl";
import { useNotification } from "../NotificationCenter";

interface Props {
  isOpen: boolean;
  onClose: () => void;
  serverId: string;
  serverName: string;
}

const ServerModerationModal: React.FC<Props> = ({
  isOpen,
  onClose,
  serverId,
  serverName,
}) => {
  const gameSlug = useGameSlug();
  const notification = useNotification();
  const createCommand = useCreateModerationCommand(gameSlug);
  const [bannerMessage, setBannerMessage] = useState("");
  const [shutdownReason, setShutdownReason] = useState("");

  if (!isOpen) return null;

  const queueBanner = async (message: string) => {
    if (message.trim().length === 0) {
      notification.show({
        tone: "error",
        title: "Failed",
        message: "Enter banner text, or use Clear Banner.",
      });
      return;
    }

    let pendingId: number | null = null;
    try {
      pendingId = notification.show({
        tone: "pending",
        title: "Sending...",
        message: message === "off" ? "Clearing the server banner." : "Sending banner update to the live server.",
        durationMs: null,
      });
      await createCommand.mutateAsync({
        action: "server_announcement",
        serverId,
        message,
      });
      notification.dismiss(pendingId);
      notification.show({
        tone: "success",
        title: "Successful",
        message: message === "off" ? "Server banner clear request sent." : "Server banner request sent.",
      });
      onClose();
    } catch (submitError) {
      if (pendingId !== null) notification.dismiss(pendingId);
      notification.show({
        tone: "error",
        title: "Failed",
        message:
          submitError instanceof Error
            ? submitError.message
            : "Failed to queue server banner.",
      });
    }
  };

  const queueShutdown = async () => {
    if (
      !window.confirm(
        "Queue a shutdown for this live server? Players will be kicked when the command runs."
      )
    ) {
      return;
    }

    let pendingId: number | null = null;
    try {
      pendingId = notification.show({
        tone: "pending",
        title: "Sending...",
        message: "Sending shutdown request to the live server.",
        durationMs: null,
      });
      await createCommand.mutateAsync({
        action: "shutdown_server",
        serverId,
        reason: shutdownReason.trim() || "Server shutdown requested by staff",
      });
      notification.dismiss(pendingId);
      notification.show({
        tone: "success",
        title: "Successful",
        message: "Server shutdown request sent.",
      });
      onClose();
    } catch (submitError) {
      if (pendingId !== null) notification.dismiss(pendingId);
      notification.show({
        tone: "error",
        title: "Failed",
        message:
          submitError instanceof Error
            ? submitError.message
            : "Failed to queue server shutdown.",
      });
    }
  };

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
              Server tools
            </p>
            <h3 style={{ margin: "4px 0 0 0" }}>{serverName}</h3>
            <p className="muted small" style={{ marginTop: 4 }}>
              Server ID: {serverId}
            </p>
          </div>
          <button className="mod-close" onClick={onClose} type="button" aria-label="Close modal">
            x
          </button>
        </div>

        <div className="mod-message">
          <span className="muted small">Server Banner</span>
          <textarea
            value={bannerMessage}
            onChange={(event) => setBannerMessage(event.target.value)}
            placeholder="Banner text for this server"
            rows={3}
          />
          <div className="mod-actions" style={{ gridTemplateColumns: "repeat(2, minmax(0, 1fr))", marginTop: 10 }}>
            <button
              className="view-map"
              type="button"
              onClick={() => void queueBanner(bannerMessage)}
              disabled={createCommand.isPending}
            >
              {createCommand.isPending ? "Queueing..." : "Set Banner"}
            </button>
            <button
              className="view-map"
              type="button"
              onClick={() => void queueBanner("off")}
              disabled={createCommand.isPending}
            >
              Clear Banner
            </button>
          </div>
        </div>

        <div className="mod-message">
          <span className="muted small">Shutdown Reason</span>
          <textarea
            value={shutdownReason}
            onChange={(event) => setShutdownReason(event.target.value)}
            placeholder="Reason shown when the server is shut down"
            rows={3}
          />
        </div>

        <div className="mod-actions" style={{ gridTemplateColumns: "repeat(2, minmax(0, 1fr))" }}>
          <button
            className="view-map"
            type="button"
            onClick={onClose}
            disabled={createCommand.isPending}
            style={{ background: "transparent", color: "inherit" }}
          >
            Cancel
          </button>
          <button
            className="join-button"
            type="button"
            onClick={() => void queueShutdown()}
            disabled={createCommand.isPending}
            style={{ background: "#ef4444", color: "#0b0f1e" }}
          >
            {createCommand.isPending ? "Queueing..." : "Shutdown Server"}
          </button>
        </div>
      </div>
    </div>
  );
};

export default ServerModerationModal;
