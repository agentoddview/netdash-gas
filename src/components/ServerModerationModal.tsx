import React, { useState } from "react";
import { useGameSlug } from "../GameContext";
import { useCreateModerationCommand } from "../hooks/useModerationControl";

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
  const createCommand = useCreateModerationCommand(gameSlug);
  const [bannerMessage, setBannerMessage] = useState("");
  const [shutdownReason, setShutdownReason] = useState("");
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const queueBanner = async (message: string) => {
    setError(null);
    if (message.trim().length === 0) {
      setError("Enter banner text, or use Clear Banner.");
      return;
    }

    try {
      await createCommand.mutateAsync({
        action: "server_announcement",
        serverId,
        message,
      });
      onClose();
    } catch (submitError) {
      setError(
        submitError instanceof Error ? submitError.message : "Failed to queue server banner."
      );
    }
  };

  const queueShutdown = async () => {
    setError(null);
    if (
      !window.confirm(
        "Queue a shutdown for this live server? Players will be kicked when the command runs."
      )
    ) {
      return;
    }

    try {
      await createCommand.mutateAsync({
        action: "shutdown_server",
        serverId,
        reason: shutdownReason.trim() || "Server shutdown requested by staff",
      });
      onClose();
    } catch (submitError) {
      setError(
        submitError instanceof Error ? submitError.message : "Failed to queue server shutdown."
      );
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

        {error && (
          <p className="mod-error" role="alert">
            {error}
          </p>
        )}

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
