import React, { useEffect, useMemo, useRef, useState } from "react";
import { Bell, BellOff } from "lucide-react";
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
  onSelectPlayer: (robloxUserId: number, serverId: string | null) => void;
  onSelectStop: (stopName: string, serverId: string | null) => void;
  onOpenCash: (robloxUserId: number) => void;
};

type NotificationPanelCache = {
  stack: PlayerEvent[];
  lastSeenId: number;
  queuedEvents: PlayerEvent[];
};

const notificationPanelCache = new Map<string, NotificationPanelCache>();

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
  onSelectPlayer,
  onSelectStop,
  onOpenCash,
}) => {
  const {
    notificationsVisible,
    notificationsCollapsed,
    notificationCategories,
    setNotificationsCollapsed,
  } = useDashboardPreferences();
  const { events, error } = useServerPlayerEvents(
    serverId,
    notificationsVisible && Boolean(serverId),
    1200
  );
  const [stack, setStack] = useState<typeof events>([]);
  const seededServerIdRef = useRef<string | null>(null);
  const lastSeenIdRef = useRef(0);
  const queuedEventsRef = useRef<PlayerEvent[]>([]);
  const cacheKey = serverId ?? "";

  useEffect(() => {
    if (!serverId) {
      setStack([]);
      seededServerIdRef.current = null;
      lastSeenIdRef.current = 0;
      queuedEventsRef.current = [];
      return;
    }
    const cached = notificationPanelCache.get(cacheKey);
    setStack(cached?.stack ?? []);
    seededServerIdRef.current = cached ? serverId : null;
    lastSeenIdRef.current = cached?.lastSeenId ?? 0;
    queuedEventsRef.current = cached?.queuedEvents ?? [];
  }, [cacheKey, serverId]);

  useEffect(() => {
    if (!serverId) return;
    notificationPanelCache.set(cacheKey, {
      stack,
      lastSeenId: lastSeenIdRef.current,
      queuedEvents: queuedEventsRef.current,
    });
  }, [cacheKey, serverId, stack]);

  useEffect(() => {
    if (!serverId || !notificationsVisible) return;
    const newestId = events.length > 0 ? events[events.length - 1].id : 0;
    if (seededServerIdRef.current !== serverId) {
      seededServerIdRef.current = serverId;
      lastSeenIdRef.current = newestId;
      setStack([]);
      queuedEventsRef.current = [];
      return;
    }

    const nextEvents = events.filter(
      (event) => event.id > lastSeenIdRef.current
    );
    if (nextEvents.length === 0) return;
    lastSeenIdRef.current =
      nextEvents[nextEvents.length - 1]?.id ?? lastSeenIdRef.current;
    const queuedIds = new Set(queuedEventsRef.current.map((event) => event.id));
    queuedEventsRef.current = [
      ...queuedEventsRef.current,
      ...nextEvents.filter((event) => !queuedIds.has(event.id)),
    ];
  }, [events, notificationsVisible, serverId]);

  useEffect(() => {
    if (!serverId || !notificationsVisible) return undefined;
    const interval = window.setInterval(() => {
      const nextEvent = queuedEventsRef.current.shift();
      if (!nextEvent) return;
      setStack((current) => {
        if (current.some((event) => event.id === nextEvent.id)) return current;
        return [...current, nextEvent].slice(-25);
      });
    }, 220);
    return () => window.clearInterval(interval);
  }, [notificationsVisible, serverId]);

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
              onClick={() => onSelectPlayer(part.robloxUserId, event.serverId)}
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
              onClick={() => onSelectStop(part.stopName, event.serverId)}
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
              onClick={() => onOpenCash(part.robloxUserId)}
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
        notificationsCollapsed ? " live-notifications-panel--collapsed" : ""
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
          onClick={() => setNotificationsCollapsed(!notificationsCollapsed)}
        >
          {notificationsCollapsed ? <Bell size={14} /> : <BellOff size={14} />}
          {notificationsCollapsed
            ? `Show Events${
                filteredStack.length > 0 ? ` (${filteredStack.length})` : ""
              }`
            : "Hide Events"}
        </button>
      </div>

      <div
        className="live-notifications-panel__content"
        aria-hidden={notificationsCollapsed}
      >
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
      </div>
    </div>
  );
};

export default LiveNotificationsPanel;
