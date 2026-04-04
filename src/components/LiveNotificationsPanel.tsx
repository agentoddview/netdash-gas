import React, { useEffect, useMemo, useRef, useState } from "react";
import { Bell, BellOff } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useDashboardPreferences } from "../DashboardPreferencesContext";
import { useServerPlayerEvents } from "../hooks/useServerPlayerEvents";
import type { PlayerEvent } from "../hooks/usePlayerSessionDetail";
import {
  PLAYER_EVENT_CATEGORY_COLORS,
  coerceNotificationCategory,
  describePlayerEvent,
  type PlayerEventTextPart,
} from "../utils/playerEvents";
import "./LiveNotificationsPanel.css";

type LiveNotificationsPanelProps = {
  serverId: string | null;
  serverLabel?: string | null;
};

const formatEventTime = (value: number) => {
  const date = new Date(value * 1000);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleTimeString([], {
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
  });
};

const shortenServerId = (value: string | null | undefined) => {
  if (!value) return "No server";
  const [, jobId] = value.split(":");
  const displayValue = jobId || value;
  return displayValue.length > 12
    ? `${displayValue.slice(0, 12)}...`
    : displayValue;
};

const LiveNotificationsPanel: React.FC<LiveNotificationsPanelProps> = ({
  serverId,
  serverLabel,
}) => {
  const navigate = useNavigate();
  const { notificationsVisible, notificationCategories } =
    useDashboardPreferences();
  const { events, error } = useServerPlayerEvents(
    serverId,
    notificationsVisible && Boolean(serverId),
    3000
  );
  const [collapsed, setCollapsed] = useState(false);
  const [stack, setStack] = useState<typeof events>([]);
  const seededServerIdRef = useRef<string | null>(null);
  const lastSeenIdRef = useRef(0);

  useEffect(() => {
    setStack([]);
    seededServerIdRef.current = null;
    lastSeenIdRef.current = 0;
  }, [serverId]);

  useEffect(() => {
    if (!serverId || !notificationsVisible) return;
    const newestId = events.length > 0 ? events[events.length - 1].id : 0;
    if (seededServerIdRef.current !== serverId) {
      seededServerIdRef.current = serverId;
      lastSeenIdRef.current = newestId;
      setStack([]);
      return;
    }

    const nextEvents = events.filter(
      (event) => event.id > lastSeenIdRef.current
    );
    if (nextEvents.length === 0) return;
    lastSeenIdRef.current =
      nextEvents[nextEvents.length - 1]?.id ?? lastSeenIdRef.current;
    setStack((current) => {
      const knownIds = new Set(current.map((event) => event.id));
      return [
        ...current,
        ...nextEvents.filter((event) => !knownIds.has(event.id)),
      ].slice(-25);
    });
  }, [events, notificationsVisible, serverId]);

  const filteredStack = useMemo(
    () =>
      stack.filter(
        (event) =>
          notificationCategories[coerceNotificationCategory(event.category)]
      ),
    [notificationCategories, stack]
  );

  const resolvedServerLabel =
    (typeof serverLabel === "string" && serverLabel.trim()) ||
    shortenServerId(serverId);

  const navigateToStop = (stopName: string) => {
    if (!serverId) return;
    const params = new URLSearchParams({
      server: serverId,
      stop: stopName,
    });
    navigate(`/?${params.toString()}`);
  };

  const renderEventParts = (
    parts: PlayerEventTextPart[],
    event: PlayerEvent,
    prefix: string
  ) =>
    parts.map((part, index) => {
      const key = `${prefix}-${event.id}-${index}`;
      switch (part.kind) {
        case "player":
          return (
            <button
              key={key}
              type="button"
              className="live-notifications-panel__link"
              onClick={() => navigate(`/players/${part.robloxUserId}`)}
            >
              {part.text}
            </button>
          );
        case "stop":
          return (
            <button
              key={key}
              type="button"
              className="live-notifications-panel__link live-notifications-panel__link--stop"
              onClick={() => navigateToStop(part.stopName)}
            >
              {part.text}
            </button>
          );
        case "cash":
          return (
            <button
              key={key}
              type="button"
              className="live-notifications-panel__link live-notifications-panel__link--cash"
              onClick={() => navigate(`/players/${part.robloxUserId}#cash-log`)}
            >
              {part.text}
            </button>
          );
        default:
          return <React.Fragment key={key}>{part.text}</React.Fragment>;
      }
    });

  if (!notificationsVisible || !serverId) return null;

  return (
    <div
      className={`live-notifications-panel${
        collapsed ? " live-notifications-panel--collapsed" : ""
      }`}
    >
      <div className="live-notifications-panel__chrome">
        <div
          className="live-notifications-panel__server-indicator"
          title={serverId}
        >
          <span className="live-notifications-panel__server-label">
            Selected Server
          </span>
          <span className="live-notifications-panel__server-value">
            {resolvedServerLabel}
          </span>
        </div>

        <button
          type="button"
          className="live-notifications-panel__toggle"
          onClick={() => setCollapsed((current) => !current)}
        >
          {collapsed ? <Bell size={14} /> : <BellOff size={14} />}
          {collapsed
            ? `Show Events${
                filteredStack.length > 0 ? ` (${filteredStack.length})` : ""
              }`
            : "Hide Events"}
        </button>
      </div>

      {!collapsed ? (
        <>
          {error ? (
            <p className="live-notifications-panel__empty">
              Unable to load live events.
            </p>
          ) : null}

          {!error && filteredStack.length === 0 ? (
            <p className="live-notifications-panel__empty">
              Listening for new player events on this server.
            </p>
          ) : null}

          {!error && filteredStack.length > 0 ? (
            <div
              className="live-notifications-panel__list"
              aria-label="Live notifications"
            >
              {filteredStack
                .slice()
                .reverse()
                .map((event) => {
                  const description = describePlayerEvent(event);
                  const category = coerceNotificationCategory(
                    description.category
                  );
                  return (
                    <article
                      key={event.id}
                      className="live-notifications-panel__item"
                      style={
                        {
                          "--live-event-color":
                            PLAYER_EVENT_CATEGORY_COLORS[category],
                        } as React.CSSProperties
                      }
                    >
                      <div className="live-notifications-panel__item-top">
                        <span className="live-notifications-panel__item-title">
                          {renderEventParts(description.titleParts, event, "title")}
                        </span>
                        <span className="live-notifications-panel__time">
                          {formatEventTime(event.ts)}
                        </span>
                      </div>
                      {description.detail ? (
                        <p className="live-notifications-panel__detail">
                          {renderEventParts(description.detailParts, event, "detail")}
                        </p>
                      ) : null}
                    </article>
                  );
                })}
            </div>
          ) : null}
        </>
      ) : null}
    </div>
  );
};

export default LiveNotificationsPanel;
