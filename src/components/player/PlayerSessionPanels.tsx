import React, { useEffect, useMemo, useState } from "react";
import type { RouteRunDetail, RouteRunSummary } from "../../api/routeRuns";
import type { RouteProgressSnapshot } from "../../routeProgress/routeProgress";
import RouteProgressRing from "../RouteProgressRing";
import type { PlayerEvent } from "../../hooks/usePlayerSessionDetail";
import type { PlayerSession } from "../../hooks/usePlayerSessions";
import {
  PLAYER_EVENT_CATEGORY_COLORS,
  coerceNotificationCategory,
  describePlayerEvent,
  type PlayerEventTextPart,
} from "../../utils/playerEvents";
import type { StaffModerationPreset } from "../../staffNavigation";

type PlayerLiveSessionPanelProps = {
  serverName: string;
  sessionJoinedAt: number | null;
  sessionDurationSeconds: number;
  sessionEventCount: number;
  sessionRouteCount: number;
  isBusOperator: boolean;
  isViewingHistoricRun: boolean;
  busImgSrc: string | null;
  busLabel: string;
  roleVal: string;
  rankVal: string;
  cashVal: number | null;
  speedVal: number | null;
  milesVal: number | null;
  routeVal: string;
  vehicleVal: string;
  serviceStatus: string;
  currentStopName: string | null;
  nextStopName: string | null;
  selectedRouteCode: string | null;
  selectedRouteTitle: string | null;
  routeProgressSnapshot: RouteProgressSnapshot;
  activeRouteRunDetail: RouteRunDetail | null;
  filteredRouteRuns: RouteRunSummary[];
  routeRunsLoading: boolean;
  routeRunsError: boolean;
  selectedRouteRunId: string | null;
  showBackToCurrentRun: boolean;
  formatEpochSeconds: (value: number | null | undefined) => string;
  formatPlayTime: (value: number) => string;
  formatNumber: (value: unknown) => string;
  onSelectRouteRun: (runId: string | null) => void;
  onBackToCurrentRun: () => void;
  onStopClick: (stopName: string) => void;
};

type SessionHistorySectionProps = {
  sessions: PlayerSession[];
  selectedSessionId: number | null;
  selectedSession: PlayerSession | null;
  sessionEvents: PlayerEvent[];
  sessionRouteRuns: RouteRunSummary[];
  sessionsLoading: boolean;
  sessionsError: string | null;
  sessionDetailLoading: boolean;
  sessionDetailError: string | null;
  nextCursor: string | null;
  isFetchingMore: boolean;
  formatDate: (value: string | null) => string;
  formatEpochSeconds: (value: number | null | undefined) => string;
  formatPlayTime: (value: number) => string;
  formatNumber: (value: unknown) => string;
  formatSignedCurrency: (value: number | null | undefined) => string;
  onLoadMore: () => void;
  onSelectSession: (sessionId: number) => void;
  onSelectPlayerEventPlayer?: (robloxUserId: number) => void;
  onOpenModerationAction?: (preset: StaffModerationPreset) => void;
};

export const PlayerLiveSessionPanel: React.FC<PlayerLiveSessionPanelProps> = ({
  serverName,
  sessionJoinedAt,
  sessionDurationSeconds,
  sessionEventCount,
  sessionRouteCount,
  isBusOperator,
  isViewingHistoricRun,
  busImgSrc,
  busLabel,
  roleVal,
  rankVal,
  cashVal,
  speedVal,
  milesVal,
  routeVal,
  vehicleVal,
  serviceStatus,
  currentStopName,
  nextStopName,
  selectedRouteCode,
  selectedRouteTitle,
  routeProgressSnapshot,
  activeRouteRunDetail,
  filteredRouteRuns,
  routeRunsLoading,
  routeRunsError,
  selectedRouteRunId,
  showBackToCurrentRun,
  formatEpochSeconds,
  formatPlayTime,
  formatNumber,
  onSelectRouteRun,
  onBackToCurrentRun,
  onStopClick,
}) => {
  const orderedStops = routeProgressSnapshot.orderedStops;
  const stopColors = routeProgressSnapshot.colors;
  const isDeadhead =
    routeProgressSnapshot.isDeadheading && Boolean(nextStopName);

  return (
    <section className="panel" style={{ marginBottom: 16 }}>
      <div className="panel-header">
        <div>
          <p className="muted small">Current session</p>
          <h3 style={{ margin: 0 }}>{serverName}</h3>
          <p className="muted small" style={{ marginTop: 6 }}>
            Joined {formatEpochSeconds(sessionJoinedAt)} · Live for{" "}
            {formatPlayTime(sessionDurationSeconds)}
          </p>
        </div>
        {isBusOperator ? (
          <RouteProgressRing
            snapshot={routeProgressSnapshot}
            size={74}
            strokeWidth={8}
            label="Completion"
            className="route-timeline-progress route-timeline-progress--header"
          />
        ) : null}
      </div>

      <div className={isBusOperator ? "live-session-grid" : ""}>
        <div className="live-session-left">
          {isBusOperator ? (
            <div className="live-session-bus-hero">
              {busImgSrc ? (
                <img src={busImgSrc} alt={busLabel} />
              ) : (
                <div className="live-session-bus-hero-empty">
                  {isViewingHistoricRun ? "Historic route summary" : "No bus image"}
                </div>
              )}
              <div className="live-session-bus-watermark">{busLabel}</div>
            </div>
          ) : null}

          <div className="live-stats-compact">
            <div className="live-session-tile">
              <p className="live-session-tile-label">Role / Rank</p>
              <p className="live-session-tile-value">{roleVal}</p>
              <p className="live-session-tile-subtle">Rank {rankVal}</p>
            </div>
            <div className="live-session-tile">
              <p className="live-session-tile-label">Cash</p>
              <p className="live-session-tile-value">
                {cashVal === null ? "N/A" : formatNumber(cashVal)}
              </p>
            </div>
            <div className="live-session-tile">
              <p className="live-session-tile-label">Speed</p>
              <p className="live-session-tile-value">
                {speedVal === null ? "N/A" : `${Math.round(speedVal)} mph`}
              </p>
            </div>
            <div className="live-session-tile">
              <p className="live-session-tile-label">Miles</p>
              <p className="live-session-tile-value">
                {milesVal === null ? "N/A" : milesVal.toFixed(2)}
              </p>
            </div>
            <div className="live-session-tile">
              <p className="live-session-tile-label">Session Events</p>
              <p className="live-session-tile-value">
                {formatNumber(sessionEventCount)}
              </p>
            </div>
            <div className="live-session-tile">
              <p className="live-session-tile-label">Routes This Session</p>
              <p className="live-session-tile-value">
                {formatNumber(sessionRouteCount)}
              </p>
            </div>
            {isBusOperator ? (
              <>
                <div className="live-session-tile">
                  <p className="live-session-tile-label">Route</p>
                  <p className="live-session-tile-value">{routeVal}</p>
                  <p className="live-session-tile-subtle">{serviceStatus}</p>
                </div>
                <div className="live-session-tile">
                  <p className="live-session-tile-label">Vehicle</p>
                  <p className="live-session-tile-value">{vehicleVal}</p>
                  <p className="live-session-tile-subtle">{busLabel}</p>
                </div>
                <div className="live-session-tile">
                  <p className="live-session-tile-label">Current Stop</p>
                  <p className="live-session-tile-value">
                    {currentStopName || "N/A"}
                  </p>
                </div>
                <div className="live-session-tile">
                  <p className="live-session-tile-label">Next Stop</p>
                  <p className="live-session-tile-value">
                    {nextStopName || "N/A"}
                  </p>
                </div>
              </>
            ) : null}
          </div>

          {isBusOperator ? (
            <div className="route-runs-toolbar" style={{ margin: 0 }}>
              <div className="route-runs-header">
                <p className="muted small" style={{ margin: 0 }}>
                  Route Runs (Last 24h)
                </p>
                {showBackToCurrentRun ? (
                  <button
                    type="button"
                    className="cash-page-btn"
                    onClick={onBackToCurrentRun}
                  >
                    Back to Current Run
                  </button>
                ) : null}
              </div>
              {routeRunsLoading ? (
                <p className="route-runs-muted">Loading route runs...</p>
              ) : null}
              {routeRunsError ? (
                <p className="route-runs-muted">Unable to load route runs.</p>
              ) : null}
              {!routeRunsLoading && !routeRunsError ? (
                <select
                  className="route-runs-select"
                  value={selectedRouteRunId ?? ""}
                  onChange={(event) => {
                    const next = event.target.value.trim();
                    onSelectRouteRun(next.length > 0 ? next : null);
                  }}
                >
                  <option value="">No Run Selected</option>
                  {filteredRouteRuns.map((run) => (
                    <option key={run.id} value={run.id}>
                      {(run.route_code ?? "Unknown route").trim()} |{" "}
                      {formatPlayTime(run.duration_s ?? 0)} |{" "}
                      {run.vehicle ?? "Unknown vehicle"}
                    </option>
                  ))}
                </select>
              ) : null}
              {!routeRunsLoading && !routeRunsError && filteredRouteRuns.length === 0 ? (
                <p className="route-runs-muted">No route runs in the last 24 hours.</p>
              ) : null}
            </div>
          ) : null}
        </div>

        {isBusOperator ? (
          <div className="route-timeline-col">
            <div className="route-timeline-header">
              <div className="route-timeline-header-top">
                <div className="route-timeline-heading">
                  {selectedRouteCode ? (
                    <span className="route-timeline-route-badge">
                      {selectedRouteCode}
                    </span>
                  ) : null}
                  <p className="route-timeline-title">
                    {selectedRouteTitle ?? "Route"}
                  </p>
                </div>
              </div>
              <div className="route-timeline-meta">
                <span className="route-timeline-meta-item">{busLabel}</span>
                {vehicleVal !== "N/A" ? (
                  <span className="route-timeline-meta-item">Vehicle {vehicleVal}</span>
                ) : null}
                {isViewingHistoricRun && activeRouteRunDetail?.duration_s ? (
                  <span className="route-timeline-meta-item">
                    {formatPlayTime(activeRouteRunDetail.duration_s)}
                  </span>
                ) : null}
                {!isViewingHistoricRun && speedVal !== null ? (
                  <span className="route-timeline-meta-item">
                    {Math.round(speedVal)} mph
                  </span>
                ) : null}
              </div>
            </div>

            {isDeadhead ? (
              <div
                className="route-timeline-next-stop"
                style={{
                  background: "rgba(148, 163, 184, 0.08)",
                  borderColor: "rgba(148, 163, 184, 0.2)",
                }}
              >
                <span className="route-timeline-next-stop-icon">
                  <svg
                    width="18"
                    height="18"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="#94a3b8"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <circle cx="12" cy="12" r="10" />
                    <path d="M12 6v6l4 2" />
                  </svg>
                </span>
                <span style={{ color: "#94a3b8" }}>
                  Deadheading to {nextStopName}.
                </span>
              </div>
            ) : nextStopName ? (
              <div className="route-timeline-next-stop">
                <span className="route-timeline-next-stop-icon">
                  <svg
                    width="18"
                    height="18"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="#fb923c"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <circle cx="12" cy="12" r="10" />
                    <path d="M12 6v6l4 2" />
                  </svg>
                </span>
                The next stop is {nextStopName}.
              </div>
            ) : null}

            {orderedStops.length > 0 ? (
              <div className="route-timeline-list">
                {orderedStops.map((stop, idx) => {
                  const color = stopColors[idx] ?? "grey";
                  const prevColor =
                    idx > 0 ? (stopColors[idx - 1] ?? "grey") : color;
                  const nextColor =
                    idx < orderedStops.length - 1
                      ? (stopColors[idx + 1] ?? "grey")
                      : color;
                  const topLineColor =
                    idx === 0
                      ? "transparent"
                      : prevColor === "green" && color === "green"
                        ? "green"
                        : prevColor === "green" && color !== "green"
                          ? "orange"
                          : color === "green"
                            ? "green"
                            : "grey";
                  const bottomLineColor =
                    idx === orderedStops.length - 1
                      ? "transparent"
                      : color === "green" && nextColor === "green"
                        ? "green"
                        : color === "green" && nextColor !== "green"
                          ? "orange"
                          : "grey";
                  const isCurrent = idx === routeProgressSnapshot.currentStopIndex;
                  const isNext = idx === routeProgressSnapshot.nextStopIndex;

                  return (
                    <div
                      key={`${stop}-${idx}`}
                      className="route-timeline-stop"
                      onClick={() => onStopClick(stop)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(event) => {
                        if (event.key === "Enter" || event.key === " ") {
                          onStopClick(stop);
                        }
                      }}
                    >
                      <div className="route-timeline-line-col">
                        <div
                          className={`route-timeline-line-segment ${
                            topLineColor === "transparent"
                              ? ""
                              : `route-timeline-line-${topLineColor}`
                          }`}
                          style={
                            topLineColor === "transparent"
                              ? { background: "transparent" }
                              : undefined
                          }
                        />
                        <div
                          className={`route-timeline-dot route-timeline-dot-${color}${
                            isCurrent
                              ? " route-timeline-dot--current"
                              : isNext
                                ? " route-timeline-dot--next"
                                : ""
                          }`}
                        />
                        <div
                          className={`route-timeline-line-segment ${
                            bottomLineColor === "transparent"
                              ? ""
                              : `route-timeline-line-${bottomLineColor}`
                          }`}
                          style={
                            bottomLineColor === "transparent"
                              ? { background: "transparent" }
                              : undefined
                          }
                        />
                      </div>
                      <span
                        className={`route-timeline-stop-name route-timeline-stop-name-${color}`}
                      >
                        {stop}
                      </span>
                      {isCurrent ? (
                        <span
                          className="route-timeline-stop-status"
                          style={{ color: "#22c55e" }}
                        >
                          Current
                        </span>
                      ) : null}
                      {isNext && !isCurrent ? (
                        <span
                          className="route-timeline-stop-status"
                          style={{ color: "#fb923c" }}
                        >
                          Next
                        </span>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="route-timeline-empty">No route stop data available.</div>
            )}
          </div>
        ) : null}
      </div>
    </section>
  );
};

export const SessionHistorySection: React.FC<SessionHistorySectionProps> = ({
  sessions,
  selectedSessionId,
  selectedSession,
  sessionEvents,
  sessionRouteRuns,
  sessionsLoading,
  sessionsError,
  sessionDetailLoading,
  sessionDetailError,
  nextCursor,
  isFetchingMore,
  formatDate,
  formatEpochSeconds,
  formatPlayTime,
  formatNumber,
  formatSignedCurrency,
  onLoadMore,
  onSelectSession,
  onSelectPlayerEventPlayer,
  onOpenModerationAction,
}) => {
  const [filter, setFilter] = useState<
    "all" | "live" | "ended" | "bus_operator" | "passenger" | "other"
  >("all");
  const [sessionPage, setSessionPage] = useState(1);
  const [sessionPageSize, setSessionPageSize] = useState(10);
  const [pendingNextPage, setPendingNextPage] = useState(false);
  const [expandedEvents, setExpandedEvents] = useState<Record<number, boolean>>(
    {}
  );

  const filteredSessions = useMemo(() => {
    return sessions.filter((session) => {
      switch (filter) {
        case "live":
          return session.isActive;
        case "ended":
          return !session.isActive;
        case "bus_operator":
          return (session.lastTeam ?? session.lastRole ?? "")
            .toLowerCase()
            .includes("bus operator");
        case "passenger":
          return (session.lastTeam ?? session.lastRole ?? "")
            .toLowerCase()
            .includes("passenger");
        case "other": {
          const team = (session.lastTeam ?? session.lastRole ?? "").toLowerCase();
          return !session.isActive &&
            !team.includes("bus operator") &&
            !team.includes("passenger");
        }
        default:
          return true;
      }
    });
  }, [filter, sessions]);

  useEffect(() => {
    setSessionPage(1);
    setPendingNextPage(false);
  }, [filter, sessionPageSize]);

  const totalLoadedPages = Math.max(
    1,
    Math.ceil(filteredSessions.length / sessionPageSize)
  );

  const visibleSessionPage = Math.min(sessionPage, totalLoadedPages);
  const pageStartIndex = (visibleSessionPage - 1) * sessionPageSize;
  const pagedSessions = filteredSessions.slice(
    pageStartIndex,
    pageStartIndex + sessionPageSize
  );
  const canGoPreviousPage = visibleSessionPage > 1;
  const canGoNextPage =
    visibleSessionPage < totalLoadedPages || Boolean(nextCursor) || pendingNextPage;

  useEffect(() => {
    const requiredVisibleCount = visibleSessionPage * sessionPageSize;
    if (filteredSessions.length >= requiredVisibleCount) return;
    if (isFetchingMore || !nextCursor) return;
    onLoadMore();
  }, [
    filteredSessions.length,
    isFetchingMore,
    nextCursor,
    onLoadMore,
    sessionPageSize,
    visibleSessionPage,
  ]);

  useEffect(() => {
    if (!pendingNextPage) return;

    const nextPageStartIndex = visibleSessionPage * sessionPageSize;
    if (filteredSessions.length > nextPageStartIndex) {
      setSessionPage(visibleSessionPage + 1);
      setPendingNextPage(false);
      return;
    }

    if (isFetchingMore) return;

    if (nextCursor) {
      onLoadMore();
      return;
    }

    setPendingNextPage(false);
  }, [
    filteredSessions.length,
    isFetchingMore,
    nextCursor,
    onLoadMore,
    pendingNextPage,
    sessionPageSize,
    visibleSessionPage,
  ]);

  const activeDetailSessionId = selectedSession?.id ?? null;
  const previewEvents =
    selectedSessionId !== null && selectedSessionId === activeDetailSessionId
      ? sessionEvents
      : [];
  const previewRouteRuns =
    selectedSessionId !== null && selectedSessionId === activeDetailSessionId
      ? sessionRouteRuns
      : [];

  const filterOptions: Array<{
    value: "all" | "live" | "ended" | "bus_operator" | "passenger" | "other";
    label: string;
  }> = [
    { value: "all", label: "All" },
    { value: "live", label: "Live" },
    { value: "ended", label: "Ended" },
    { value: "bus_operator", label: "Bus Operator" },
    { value: "passenger", label: "Passenger" },
    { value: "other", label: "Other" },
  ];

  const handlePreviousPage = () => {
    setPendingNextPage(false);
    setSessionPage((current) => Math.max(1, current - 1));
  };

  const handleNextPage = () => {
    if (visibleSessionPage < totalLoadedPages) {
      setSessionPage((current) => current + 1);
      return;
    }

    if (nextCursor && !isFetchingMore) {
      setPendingNextPage(true);
      onLoadMore();
    }
  };

  const deriveTeams = (session: PlayerSession, events: PlayerEvent[]) => {
    const seen = new Set<string>();
    const push = (value: string | null | undefined) => {
      if (typeof value !== "string") return;
      const trimmed = value.trim();
      if (!trimmed) return;
      seen.add(trimmed);
    };
    push(session.lastTeam);
    push(session.lastRole);
    for (const event of events) {
      if (event.type !== "team_changed") continue;
      const payload = event.payload ?? null;
      const previous =
        payload && typeof payload.previous === "object" && payload.previous
          ? (payload.previous as Record<string, unknown>)
          : null;
      const current =
        payload && typeof payload.current === "object" && payload.current
          ? (payload.current as Record<string, unknown>)
          : null;
      push(typeof previous?.team === "string" ? previous.team : null);
      push(typeof previous?.role === "string" ? previous.role : null);
      push(typeof current?.team === "string" ? current.team : null);
      push(typeof current?.role === "string" ? current.role : null);
    }
    return Array.from(seen);
  };

  const renderEventParts = (
    parts: PlayerEventTextPart[],
    prefix: string
  ) =>
    parts.map((part, index) => {
      const key = `${prefix}-${index}`;
      switch (part.kind) {
        case "player":
          if (!onSelectPlayerEventPlayer) {
            return <React.Fragment key={key}>{part.text}</React.Fragment>;
          }
          return (
            <button
              key={key}
              type="button"
              className="session-history-event-link"
              onClick={() => onSelectPlayerEventPlayer(part.robloxUserId)}
            >
              {part.text}
            </button>
          );
        case "moderation":
          if (!onOpenModerationAction) {
            return <React.Fragment key={key}>{part.text}</React.Fragment>;
          }
          return (
            <button
              key={key}
              type="button"
              className="session-history-event-link session-history-event-link--moderation"
              onClick={() => onOpenModerationAction(part.preset)}
            >
              {part.text}
            </button>
          );
        default:
          return <React.Fragment key={key}>{part.text}</React.Fragment>;
      }
    });

  return (
    <section className="panel">
      <div className="panel-header">
        <div>
          <p className="muted small">History</p>
          <h3 style={{ margin: 0 }}>Session History</h3>
          <p className="muted">
            Recent-first sessions with team changes, routes, and event previews.
          </p>
        </div>
        <div className="session-history-toolbar">
          <div className="session-history-toolbar__left">
            <div className="session-history-filters">
              {filterOptions.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  className={`session-history-filter${
                    filter === option.value ? " session-history-filter--active" : ""
                  }`}
                  onClick={() => setFilter(option.value)}
                >
                  {option.label}
                </button>
              ))}
            </div>
            <label className="session-history-page-size">
              <span className="table-muted">Sessions per page</span>
              <select
                className="cash-page-select"
                value={sessionPageSize}
                onChange={(event) => setSessionPageSize(Number(event.target.value))}
              >
                {[10, 20, 30, 50].map((size) => (
                  <option key={size} value={size}>
                    {size}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="session-history-pagination">
            <button
              type="button"
              className="cash-page-btn"
              onClick={handlePreviousPage}
              disabled={!canGoPreviousPage}
            >
              Previous
            </button>
            <span className="table-muted">
              Page {visibleSessionPage} of {totalLoadedPages}
              {nextCursor ? "+" : ""}
            </span>
            <button
              type="button"
              className="cash-page-btn"
              onClick={handleNextPage}
              disabled={!canGoNextPage || isFetchingMore}
            >
              {isFetchingMore || pendingNextPage ? "Loading..." : "Next"}
            </button>
          </div>
        </div>
      </div>

      {sessionsLoading && sessions.length === 0 ? (
        <p className="muted">Loading session history...</p>
      ) : null}
      {sessionsError && sessions.length === 0 ? (
        <p className="inline-error">Unable to load session history: {sessionsError}</p>
      ) : null}
      {!sessionsLoading && !sessionsError && sessions.length === 0 ? (
        <p className="muted">No session history recorded yet.</p>
      ) : null}
      {!sessionsLoading && !sessionsError && sessions.length > 0 && filteredSessions.length === 0 ? (
        <p className="muted">No sessions match the current filter.</p>
      ) : null}

      {filteredSessions.length > 0 ? (
        <div className="session-history-list session-history-list--stacked">
          {pagedSessions.map((session) => {
            const isExpanded = selectedSessionId === session.id;
            const rowEvents =
              isExpanded && activeDetailSessionId === session.id ? previewEvents : [];
            const rowRouteRuns =
              isExpanded && activeDetailSessionId === session.id ? previewRouteRuns : [];
            const rowTeams = deriveTeams(session, rowEvents);
            const showAllEvents = Boolean(expandedEvents[session.id]);
            const visibleEvents = showAllEvents ? rowEvents : rowEvents.slice(0, 5);
            const remainingEvents = Math.max(0, rowEvents.length - visibleEvents.length);

            return (
              <article
                key={session.id}
                className={`session-history-card${
                  isExpanded ? " session-history-card--active" : ""
                }`}
              >
                <button
                  type="button"
                  className="session-history-card__summary"
                  onClick={() => onSelectSession(session.id)}
                >
                  <div className="session-history-card__top">
                    <div className="session-history-card__title-group">
                      <span className="session-history-row-title">
                        {session.isActive ? "Current session" : `Session #${session.id}`}
                      </span>
                      <div className="session-history-card__badges">
                        <span className="pill">
                          {session.isActive ? "Live" : formatPlayTime(session.durationSeconds)}
                        </span>
                        {session.lastTeam || session.lastRole ? (
                          <span className="pill">
                            {session.lastTeam ?? session.lastRole}
                          </span>
                        ) : null}
                      </div>
                    </div>
                    <span className="session-history-card__arrow">
                      {isExpanded ? "Hide" : "Open"}
                    </span>
                  </div>

                  <div className="session-history-card__meta-grid">
                    <div className="session-history-card__meta-item">
                      <span className="session-history-summary-label">Joined</span>
                      <span className="session-history-summary-value">
                        {formatEpochSeconds(session.joinedAt)}
                      </span>
                    </div>
                    <div className="session-history-card__meta-item">
                      <span className="session-history-summary-label">Left</span>
                      <span className="session-history-summary-value">
                        {session.leftAt
                          ? formatEpochSeconds(session.leftAt)
                          : "Still active"}
                      </span>
                    </div>
                    <div className="session-history-card__meta-item">
                      <span className="session-history-summary-label">Duration</span>
                      <span className="session-history-summary-value">
                        {formatPlayTime(session.durationSeconds)}
                      </span>
                    </div>
                    <div className="session-history-card__meta-item">
                      <span className="session-history-summary-label">Routes</span>
                      <span className="session-history-summary-value">
                        {formatNumber(session.routeCount)}
                      </span>
                    </div>
                    <div className="session-history-card__meta-item">
                      <span className="session-history-summary-label">Events</span>
                      <span className="session-history-summary-value">
                        {formatNumber(session.eventCount)}
                      </span>
                    </div>
                    <div className="session-history-card__meta-item">
                      <span className="session-history-summary-label">Last Cash</span>
                      <span className="session-history-summary-value">
                        {session.lastCash === null
                          ? "N/A"
                          : `$${formatNumber(session.lastCash)}`}
                      </span>
                    </div>
                  </div>

                  <div className="session-history-card__chips">
                    <span className="session-history-chip">
                      Routes:{" "}
                      {session.routeCodes.length > 0
                        ? session.routeCodes.join(", ")
                        : "None"}
                    </span>
                    <span className="session-history-chip">
                      Teams: {rowTeams.length > 0 ? rowTeams.join(", ") : "Unknown"}
                    </span>
                  </div>
                </button>

                {isExpanded ? (
                  <div className="session-history-card__detail">
                    <div className="session-history-runs">
                      <div>
                        <p className="muted small" style={{ margin: 0 }}>
                          Session Routes
                        </p>
                        <h4 style={{ margin: "4px 0 0" }}>
                          Routes driven during this session
                        </h4>
                      </div>
                      {sessionDetailLoading ? (
                        <p className="muted" style={{ margin: 0 }}>
                          Loading session detail...
                        </p>
                      ) : null}
                      {!sessionDetailLoading && rowRouteRuns.length > 0 ? (
                        <div className="session-history-runs-list">
                          {rowRouteRuns.map((run) => (
                            <div key={run.id} className="session-history-run">
                              <div>
                                <div className="session-history-run-title">
                                  {run.route_code ?? "Unknown route"}
                                </div>
                                <div className="session-history-run-meta">
                                  <span>{run.vehicle ?? "Unknown vehicle"}</span>
                                  <span>{formatPlayTime(run.duration_s ?? 0)}</span>
                                  <span>{run.point_count ?? 0} points</span>
                                </div>
                              </div>
                              {run.started_at ? (
                                <span className="table-muted">
                                  {formatDate(run.started_at)}
                                </span>
                              ) : null}
                            </div>
                          ))}
                        </div>
                      ) : null}
                      {!sessionDetailLoading && rowRouteRuns.length === 0 ? (
                        <p className="muted" style={{ margin: 0 }}>
                          No route runs recorded for this session.
                        </p>
                      ) : null}
                    </div>

                    <div className="session-history-events">
                      <div className="session-history-events__header">
                        <div>
                          <p className="muted small" style={{ margin: 0 }}>
                            Event Log
                          </p>
                          <h4 style={{ margin: "4px 0 0" }}>
                            Ordered session activity
                          </h4>
                        </div>
                        {rowEvents.length > 5 ? (
                          <button
                            type="button"
                            className="view-map"
                            onClick={() =>
                              setExpandedEvents((current) => ({
                                ...current,
                                [session.id]: !current[session.id],
                              }))
                            }
                          >
                            {showAllEvents ? "Show Fewer Events" : "Show All Events"}
                          </button>
                        ) : null}
                      </div>
                      {sessionDetailError && activeDetailSessionId === session.id ? (
                        <p className="inline-error">
                          Unable to load session activity: {sessionDetailError}
                        </p>
                      ) : null}
                      {!sessionDetailLoading &&
                      !sessionDetailError &&
                      rowEvents.length === 0 ? (
                        <p className="muted" style={{ margin: 0 }}>
                          No event log entries recorded for this session.
                        </p>
                      ) : null}
                      {!sessionDetailLoading &&
                      !sessionDetailError &&
                      rowEvents.length > 0 ? (
                        <>
                          <div className="session-history-events-list">
                            {visibleEvents.map((event) => {
                              const description = describePlayerEvent(event);
                              const category = coerceNotificationCategory(
                                description.category
                              );
                              return (
                                <article
                                  key={event.id}
                                  className="session-history-event"
                                  style={
                                    {
                                      "--session-event-color":
                                        PLAYER_EVENT_CATEGORY_COLORS[category],
                                    } as React.CSSProperties
                                  }
                                >
                                  <div className="session-history-event-top">
                                    <span className="session-history-event-title">
                                      {renderEventParts(
                                        description.titleParts,
                                        `title-${event.id}`
                                      )}
                                    </span>
                                    <span className="session-history-event-time">
                                      {formatEpochSeconds(event.ts)}
                                    </span>
                                  </div>
                                  {description.detail ? (
                                    <span className="session-history-event-detail">
                                      {renderEventParts(
                                        description.detailParts,
                                        `detail-${event.id}`
                                      )}
                                    </span>
                                  ) : null}
                                  {event.type === "cash_changed" ? (
                                    <span className="session-history-event-detail">
                                      Cash delta{" "}
                                      {formatSignedCurrency(event.value ?? null)}. See
                                      cash log below for the full balance history.
                                    </span>
                                  ) : null}
                                </article>
                              );
                            })}
                          </div>
                          {rowEvents.length > 5 ? (
                            <div className="session-history-events__footer">
                              <div className="session-history-events__footer-copy">
                                <span className="table-muted">
                                  Showing {visibleEvents.length} of {rowEvents.length} session activity markers.
                                </span>
                                {!showAllEvents && remainingEvents > 0 ? (
                                  <span className="session-history-events__remaining">
                                    {remainingEvents} more hidden
                                  </span>
                                ) : null}
                              </div>
                              <button
                                type="button"
                                className="view-map session-history-events__toggle"
                                onClick={() =>
                                  setExpandedEvents((current) => ({
                                    ...current,
                                    [session.id]: !current[session.id],
                                  }))
                                }
                              >
                                {showAllEvents
                                  ? "Show Fewer Events"
                                  : `Show All Events (+${remainingEvents})`}
                              </button>
                            </div>
                          ) : null}
                        </>
                      ) : null}
                    </div>
                  </div>
                ) : null}
              </article>
            );
          })}
        </div>
      ) : null}
    </section>
  );
};
