import React, { useState } from "react";
import { useGameSlug } from "../GameContext";
import { useModerationCommandSubmit } from "../hooks/useModerationCommandSubmit";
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
  const { submitCommand, isSubmitting } = useModerationCommandSubmit(gameSlug);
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

    try {
      await submitCommand({
        action: "server_announcement",
        serverId,
        message,
      }, {
        pendingMessage:
          message === "off"
            ? "Waiting for the banner clear to finish on the live server."
            : "Waiting for the banner update to finish on the live server.",
        successMessage: () =>
          message === "off"
            ? "Server banner cleared."
            : "Server banner updated.",
        failureMessage: (_command, error) =>
          error?.message ?? "Failed to queue server banner.",
      });
      onClose();
    } catch {
      return;
    }
  };

  const queueGlobalBanner = async (message: string) => {
    if (message.trim().length === 0) {
      notification.show({
        tone: "error",
        title: "Failed",
        message: "Enter banner text, or use Clear Global.",
      });
      return;
    }

    try {
      await submitCommand(
        {
          action: "global_announcement",
          message,
        },
        {
          pendingMessage:
            message === "off"
              ? "Waiting for the global banner clear to finish."
              : "Waiting for the global announcement to finish.",
          successMessage: () =>
            message === "off" ? "Global banner cleared." : "Global announcement updated.",
          failureMessage: (_command, error) =>
            error?.message ?? "Failed to queue global announcement.",
        }
      );
      onClose();
    } catch {
      return;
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

    try {
      await submitCommand({
        action: "shutdown_server",
        serverId,
        reason: shutdownReason.trim() || "Server shutdown requested by staff",
      }, {
        pendingMessage: "Waiting for the server shutdown to start.",
        successMessage: () => "Server shutdown started.",
        failureMessage: (_command, error) =>
          error?.message ?? "Failed to queue server shutdown.",
      });
      onClose();
    } catch {
      return;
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
          <span className="muted small">Header / Banner</span>
          <textarea
            value={bannerMessage}
            onChange={(event) => setBannerMessage(event.target.value)}
            placeholder="Header or banner text for the server. Use 'off' to clear it."
            rows={3}
          />
          <p className="muted small" style={{ margin: 0 }}>
            These announcement controls update the live server header/banner message.
          </p>
          <div className="mod-actions" style={{ gridTemplateColumns: "repeat(2, minmax(0, 1fr))", marginTop: 10 }}>
            <button
              className="view-map"
              type="button"
              onClick={() => void queueBanner(bannerMessage)}
              disabled={isSubmitting}
            >
              {isSubmitting ? "Queueing..." : "Server Announcement"}
            </button>
            <button
              className="view-map"
              type="button"
              onClick={() => void queueGlobalBanner(bannerMessage)}
              disabled={isSubmitting}
            >
              Global Announcement
            </button>
            <button
              className="view-map"
              type="button"
              onClick={() => void queueBanner("off")}
              disabled={isSubmitting}
            >
              Clear Server Banner
            </button>
            <button
              className="view-map"
              type="button"
              onClick={() => void queueGlobalBanner("off")}
              disabled={isSubmitting}
            >
              Clear Global Banner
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
            disabled={isSubmitting}
            style={{ background: "transparent", color: "inherit" }}
          >
            Cancel
          </button>
          <button
            className="join-button"
            type="button"
            onClick={() => void queueShutdown()}
            disabled={isSubmitting}
            style={{ background: "#ef4444", color: "#0b0f1e" }}
          >
            {isSubmitting ? "Queueing..." : "Shutdown Server"}
          </button>
        </div>
      </div>
    </div>
  );
};

export default ServerModerationModal;
