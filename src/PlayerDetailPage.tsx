import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import AppShell from "./components/AppShell";
import { Avatar } from "./components/Avatar";
import { globalStyles } from "./dashboard";
import {
  isFreeDriveRouteCode,
  isRoutedRouteCode,
  resolveCurrentRunSelection,
  shouldIncludeRunInRouteRunsList,
} from "./api/routeRuns";
import { usePlayerDetail } from "./hooks/usePlayerDetail";
import { useAvatar } from "./hooks/useAvatar";
import { useLivePlayers } from "./hooks/useLivePlayers";
import { usePlayerCashLog } from "./hooks/usePlayerCashLog";
import { useModerationHistory } from "./hooks/useStaffData";
import { useAuth } from "./AuthGate";
import { Shield } from "lucide-react";
import { useCurrentRouteRun } from "./hooks/useCurrentRouteRun";
import { usePlayerEntitlements } from "./hooks/usePlayerEntitlements";
import { useEntitlementsCatalog } from "./hooks/useEntitlementsCatalog";
import {
  usePlayerSessionDetail,
  type PlayerEvent,
} from "./hooks/usePlayerSessionDetail";
import { usePlayerSessions, type PlayerSession } from "./hooks/usePlayerSessions";
import { useRouteRun } from "./hooks/useRouteRun";
import { useRouteRuns } from "./hooks/useRouteRuns";
import {
  createDashboardPlayerState,
  createDashboardStopState,
} from "./dashboardNavigation";
import { useGame, useGameSlug } from "./GameContext";
import { entitlementsCatalog, type CatalogBus } from "./data/entitlementsCatalog";
import { buildJoinUrl } from "./utils/joinUrl";
import { groupRankLabel, nameColorForPlayer } from "./utils/nameColor";
import { prettifyBusName, getBusImageSrc } from "./utils/busImages";
import {
  PlayerLiveSessionPanel,
  SessionHistorySection,
} from "./components/player/PlayerSessionPanels";
import {
  useModerationCommandHistory,
  type ModerationCommandRecord,
} from "./hooks/useModerationControl";
import { getFallbackOrderedStopsForRoute } from "./map/routeStopOrdering";
import {
  buildRouteProgressFromHistoricRun,
  buildRouteProgressFromLiveData,
} from "./routeProgress/routeProgress";
import { createStaffControlCenterState } from "./staffNavigation";
import {
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

const playerDetailStyles = `
  .detail-table {
    width: 100%;
    border-collapse: collapse;
  }

  .detail-table th,
  .detail-table td {
    padding: 10px;
    text-align: left;
    border-bottom: 1px solid var(--border);
    font-size: 14px;
  }

  .detail-table tbody tr:hover {
    background: rgba(255, 255, 255, 0.03);
  }

  .table-muted {
    color: var(--muted);
    font-size: 13px;
  }

  .inline-error {
    margin: 0;
    color: #fca5a5;
    font-size: 13px;
  }

  .source-badge {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 4px 8px;
    border-radius: 999px;
    border: 1px solid var(--border);
    font-size: 12px;
    text-transform: capitalize;
  }

  .source-join {
    background: rgba(34, 197, 94, 0.15);
    color: #22c55e;
  }

  .source-interval {
    background: rgba(56, 189, 248, 0.15);
    color: #38bdf8;
  }

  .source-purchase {
    background: rgba(249, 115, 22, 0.15);
    color: #fb923c;
  }

  .cash-cell {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .cash-value {
    font-size: 18px;
    font-weight: 600;
  }

  .cash-time {
    font-size: 12px;
    color: var(--muted);
  }

  .cash-chart {
    height: 200px;
    background: rgba(255, 255, 255, 0.02);
    border: 1px solid var(--border);
    border-radius: 12px;
    padding: 12px;
    margin-bottom: 12px;
  }

  .cash-pagination {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    margin-top: 12px;
    flex-wrap: wrap;
  }

  .cash-page-controls {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .cash-page-select {
    padding: 6px 10px;
    border-radius: 10px;
    border: 1px solid var(--border);
    background: rgba(255, 255, 255, 0.05);
    color: var(--text);
  }

  .cash-page-btn {
    padding: 8px 12px;
    border-radius: 10px;
    border: 1px solid var(--border);
    background: rgba(255, 255, 255, 0.05);
    color: var(--text);
    cursor: pointer;
  }

  .cash-page-btn:disabled {
    opacity: 0.6;
    cursor: not-allowed;
  }

  .entitlement-toolbar {
    display: flex;
    justify-content: flex-end;
    margin-bottom: 10px;
  }

  .entitlement-toggle {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    padding: 8px 10px;
    border-radius: 10px;
    border: 1px solid var(--border);
    background: rgba(255, 255, 255, 0.03);
    font-size: 13px;
  }

  .entitlement-toggle input {
    width: 16px;
    height: 16px;
    accent-color: #4b7cff;
  }

  .entitlement-group {
    border: 1px solid var(--border);
    border-radius: 12px;
    padding: 12px;
    background: rgba(255, 255, 255, 0.02);
    display: grid;
    gap: 8px;
  }

  .entitlement-stack {
    display: grid;
    gap: 10px;
  }

  .entitlement-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    flex-wrap: wrap;
  }

  .entitlement-meta {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
    font-size: 13px;
  }

  .ownership-badge {
    padding: 4px 8px;
    border-radius: 999px;
    border: 1px solid var(--border);
    font-size: 12px;
  }

  .ownership-owned {
    background: rgba(34, 197, 94, 0.15);
    color: #22c55e;
  }

  .ownership-access {
    background: rgba(59, 130, 246, 0.15);
    color: #60a5fa;
  }

  .ownership-none {
    background: rgba(148, 163, 184, 0.2);
    color: var(--muted);
  }

  .wrap-list {
    display: grid;
    gap: 6px;
    padding-left: 12px;
  }

  .wrap-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    flex-wrap: wrap;
    font-size: 13px;
  }

  .wrap-name {
    font-weight: 500;
  }

  .entitlement-title {
    font-size: 16px;
    font-weight: 600;
  }

  .entitlement-subtitle {
    color: var(--muted);
    font-size: 12px;
  }

  .ownership-muted {
    opacity: 0.8;
  }

  .entitlement-group-muted {
    opacity: 0.75;
  }

  .wrap-row-muted {
    opacity: 0.75;
  }

  .route-runs-toolbar {
    margin: 12px 0;
    display: grid;
    gap: 8px;
  }

  .route-runs-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    flex-wrap: wrap;
  }

  .route-runs-select {
    padding: 8px 10px;
    border-radius: 10px;
    border: 1px solid var(--border);
    background: rgba(255, 255, 255, 0.05);
    color: var(--text);
    width: 100%;
  }

  .route-runs-muted {
    margin: 0;
    color: var(--muted);
    font-size: 12px;
  }

  .live-session-grid {
    display: grid;
    grid-template-columns: 340px minmax(0, 1fr);
    gap: 16px;
    margin-top: 8px;
  }

  @media (max-width: 900px) {
    .live-session-grid {
      grid-template-columns: minmax(0, 1fr);
    }

    .route-timeline-progress--header {
      margin-left: 0;
    }
  }

  .live-session-left {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .live-stats-compact {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 8px;
  }

  .live-session-bus-hero {
    position: relative;
    width: 100%;
    aspect-ratio: 16 / 9;
    border-radius: 12px;
    overflow: hidden;
    border: 1px solid var(--border);
    background: transparent;
    flex-shrink: 0;
  }

  .live-session-bus-hero img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    background: transparent;
    display: block;
  }

  .live-session-bus-hero-empty {
    width: 100%;
    height: 100%;
    display: grid;
    place-items: center;
    color: var(--muted);
    font-size: 12px;
    letter-spacing: 0.06em;
    text-transform: uppercase;
  }

  .live-session-bus-watermark {
    position: absolute;
    left: 10px;
    bottom: 10px;
    display: flex;
    align-items: center;
    gap: 6px;
    max-width: calc(100% - 20px);
    padding: 6px 10px;
    border-radius: 999px;
    background: rgba(10, 16, 30, 0.6);
    border: 1px solid rgba(255, 255, 255, 0.1);
    backdrop-filter: blur(8px);
    -webkit-backdrop-filter: blur(8px);
    font-size: 11px;
    font-weight: 600;
    color: rgba(255, 255, 255, 0.9);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .live-session-tile {
    border-radius: 10px;
    border: 1px solid var(--border);
    background: rgba(255, 255, 255, 0.03);
    padding: 10px;
  }

  .live-session-tile-label {
    margin: 0;
    font-size: 10px;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--muted);
  }

  .live-session-tile-value {
    margin: 3px 0 0;
    font-size: 14px;
    font-weight: 700;
    word-break: break-word;
  }

  .live-session-tile-subtle {
    margin: 3px 0 0;
    font-size: 11px;
    color: var(--muted);
  }

  .route-timeline-col {
    display: flex;
    flex-direction: column;
    gap: 0;
    min-height: 0;
    overflow-y: auto;
  }

  .route-timeline-col::-webkit-scrollbar {
    width: 5px;
  }

  .route-timeline-col::-webkit-scrollbar-thumb {
    border-radius: 999px;
    background: rgba(148, 163, 184, 0.35);
  }

  .route-timeline-header {
    border-radius: 12px 12px 0 0;
    border: 1px solid var(--border);
    background: rgba(255, 255, 255, 0.03);
    padding: 16px 18px;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .route-timeline-header-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    flex-wrap: wrap;
  }

  .route-timeline-heading {
    display: flex;
    align-items: center;
    gap: 10px;
    flex-wrap: wrap;
  }

  .route-timeline-progress {
    flex-shrink: 0;
  }

  .route-timeline-progress--header {
    align-self: flex-start;
    margin-left: 12px;
  }

  .route-timeline-route-badge {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    padding: 4px 10px;
    border-radius: 6px;
    background: rgba(251, 147, 60, 0.2);
    border: 1px solid rgba(251, 147, 60, 0.4);
    color: #fb923c;
    font-size: 13px;
    font-weight: 700;
    letter-spacing: 0.04em;
    white-space: nowrap;
  }

  .route-timeline-title {
    font-size: 16px;
    font-weight: 600;
    margin: 0;
  }

  .route-timeline-meta {
    display: flex;
    align-items: center;
    gap: 12px;
    flex-wrap: wrap;
    font-size: 12px;
    color: var(--muted);
  }

  .route-timeline-meta-item {
    display: inline-flex;
    align-items: center;
    gap: 4px;
  }

  .route-timeline-next-stop {
    border-left: 1px solid var(--border);
    border-right: 1px solid var(--border);
    background: rgba(251, 147, 60, 0.06);
    border-top: 1px solid rgba(251, 147, 60, 0.15);
    border-bottom: 1px solid rgba(251, 147, 60, 0.15);
    padding: 12px 18px;
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 15px;
    font-weight: 600;
  }

  .route-timeline-next-stop-icon {
    font-size: 18px;
    line-height: 1;
  }

  .route-timeline-list {
    border: 1px solid var(--border);
    border-top: none;
    border-radius: 0 0 12px 12px;
    background: rgba(255, 255, 255, 0.02);
    padding: 8px 0;
  }

  .route-timeline-stop {
    display: flex;
    align-items: center;
    gap: 0;
    padding: 0 18px;
    cursor: pointer;
    transition: background 0.15s;
    min-height: 36px;
  }

  .route-timeline-stop:hover {
    background: rgba(255, 255, 255, 0.04);
  }

  .route-timeline-line-col {
    display: flex;
    flex-direction: column;
    align-items: center;
    width: 24px;
    flex-shrink: 0;
    align-self: stretch;
    position: relative;
  }

  .route-timeline-line-segment {
    width: 2px;
    flex: 1;
    transition: background 0.6s ease;
  }

  .route-timeline-dot {
    width: 10px;
    height: 10px;
    border-radius: 50%;
    flex-shrink: 0;
    border: 2px solid var(--bg, #0b0f1e);
    box-sizing: content-box;
    z-index: 1;
    transition: background 0.6s ease, transform 0.3s ease, box-shadow 0.3s ease;
  }

  .route-timeline-dot--current {
    transform: scale(1.3);
    box-shadow: 0 0 8px rgba(34, 197, 94, 0.5);
  }

  .route-timeline-dot--next {
    transform: scale(1.2);
    box-shadow: 0 0 8px rgba(251, 147, 60, 0.45);
  }

  .route-timeline-dot-green {
    background: #22c55e;
  }

  .route-timeline-dot-orange {
    background: #fb923c;
  }

  .route-timeline-dot-grey {
    background: #94a3b8;
  }

  .route-timeline-line-green {
    background: #22c55e;
  }

  .route-timeline-line-orange {
    background: #fb923c;
  }

  .route-timeline-line-grey {
    background: rgba(148, 163, 184, 0.3);
  }

  .route-timeline-stop-name {
    padding: 8px 0 8px 10px;
    font-size: 13px;
    font-weight: 500;
    flex: 1;
    min-width: 0;
    word-break: break-word;
    transition: color 0.6s ease;
  }

  .route-timeline-stop-name-green {
    color: #22c55e;
  }

  .route-timeline-stop-name-orange {
    color: #fb923c;
    font-weight: 600;
  }

  .route-timeline-stop-name-grey {
    color: var(--muted);
  }

  .route-timeline-stop-status {
    font-size: 11px;
    color: var(--muted);
    padding-right: 4px;
    white-space: nowrap;
    animation: rt-status-slide 0.4s ease both;
  }

  @keyframes rt-status-slide {
    from {
      opacity: 0;
      transform: translateX(8px);
    }
    to {
      opacity: 1;
      transform: translateX(0);
    }
  }

  .route-timeline-empty {
    padding: 24px 18px;
    text-align: center;
    color: var(--muted);
    font-size: 13px;
    border: 1px solid var(--border);
    border-top: none;
    border-radius: 0 0 12px 12px;
    background: rgba(255, 255, 255, 0.02);
  }

  .session-history-list {
    display: grid;
    gap: 10px;
  }

  .session-history-list--stacked {
    gap: 14px;
  }

  .session-history-toolbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    flex-wrap: wrap;
  }

  .session-history-toolbar__left {
    display: flex;
    align-items: center;
    gap: 12px;
    flex-wrap: wrap;
  }

  .session-history-filters {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
  }

  .session-history-page-size {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
  }

  .session-history-pagination {
    display: inline-flex;
    align-items: center;
    gap: 10px;
    flex-wrap: wrap;
  }

  .session-history-filter {
    border-radius: 999px;
    border: 1px solid rgba(148, 163, 184, 0.24);
    background: rgba(255, 255, 255, 0.03);
    color: var(--muted);
    padding: 8px 12px;
    font-size: 12px;
    font-weight: 700;
    cursor: pointer;
  }

  .session-history-filter--active {
    color: var(--text);
    border-color: rgba(96, 165, 250, 0.45);
    background: rgba(37, 99, 235, 0.18);
    box-shadow: 0 0 0 1px rgba(96, 165, 250, 0.2);
  }

  .session-history-card {
    border-radius: 16px;
    border: 1px solid var(--border);
    background: rgba(255, 255, 255, 0.03);
    overflow: hidden;
  }

  .session-history-card--active {
    border-color: rgba(96, 165, 250, 0.55);
    box-shadow: 0 0 0 1px rgba(96, 165, 250, 0.18);
  }

  .session-history-card__summary {
    width: 100%;
    text-align: left;
    padding: 14px;
    border: none;
    background: transparent;
    color: inherit;
    cursor: pointer;
    display: grid;
    gap: 12px;
  }

  .session-history-card__top {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 12px;
  }

  .session-history-card__title-group {
    min-width: 0;
    display: grid;
    gap: 8px;
  }

  .session-history-card__badges {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
  }

  .session-history-card__arrow {
    color: var(--muted);
    font-size: 12px;
    font-weight: 700;
    white-space: nowrap;
  }

  .session-history-row-title {
    font-size: 14px;
    font-weight: 700;
  }

  .session-history-card__meta-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
    gap: 10px;
  }

  .session-history-card__meta-item {
    border-radius: 12px;
    border: 1px solid rgba(148, 163, 184, 0.18);
    background: rgba(255, 255, 255, 0.02);
    padding: 10px 12px;
    display: grid;
    gap: 4px;
  }

  .session-history-card__chips {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
  }

  .session-history-chip {
    display: inline-flex;
    align-items: center;
    max-width: 100%;
    padding: 6px 10px;
    border-radius: 999px;
    border: 1px solid rgba(148, 163, 184, 0.18);
    background: rgba(255, 255, 255, 0.03);
    color: var(--muted);
    font-size: 12px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .session-history-card__detail {
    display: grid;
    gap: 12px;
    padding: 0 14px 14px;
  }

  .session-history-summary-label {
    font-size: 10px;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--muted);
  }

  .session-history-summary-value {
    font-size: 15px;
    font-weight: 700;
  }

  .session-history-events,
  .session-history-runs {
    border-radius: 14px;
    border: 1px solid var(--border);
    background: rgba(255, 255, 255, 0.02);
    padding: 12px;
    display: grid;
    gap: 10px;
  }

  .session-history-events-list,
  .session-history-runs-list {
    display: grid;
    gap: 10px;
  }

  .session-history-events__header {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 12px;
    flex-wrap: wrap;
  }

  .session-history-event {
    border-radius: 12px;
    border: 1px solid rgba(148, 163, 184, 0.2);
    background: rgba(255, 255, 255, 0.03);
    padding: 10px 12px;
    display: grid;
    gap: 5px;
    box-shadow: inset 3px 0 0 var(--session-event-color, rgba(148, 163, 184, 0.5));
  }

  .session-history-event-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
  }

  .session-history-event-title {
    font-size: 13px;
    font-weight: 700;
  }

  .session-history-event-link {
    appearance: none;
    border: none;
    background: transparent;
    padding: 0;
    margin: 0;
    color: #bfdbfe;
    font: inherit;
    font-weight: 700;
    cursor: pointer;
  }

  .session-history-event-link:hover {
    color: #dbeafe;
  }

  .session-history-event-link--moderation {
    color: #86efac;
  }

  .session-history-event-link--moderation:hover {
    color: #bbf7d0;
  }

  .session-history-event-time {
    font-size: 11px;
    color: var(--muted);
    white-space: nowrap;
  }

  .session-history-event-detail {
    font-size: 12px;
    color: var(--muted);
  }

  .session-history-events__footer {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    flex-wrap: wrap;
    padding-top: 4px;
    border-top: 1px solid rgba(148, 163, 184, 0.14);
  }

  .session-history-events__footer-copy {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
  }

  .session-history-events__remaining {
    display: inline-flex;
    align-items: center;
    padding: 4px 8px;
    border-radius: 999px;
    border: 1px solid rgba(96, 165, 250, 0.3);
    background: rgba(37, 99, 235, 0.14);
    color: #bfdbfe;
    font-size: 11px;
    font-weight: 700;
    letter-spacing: 0.02em;
  }

  .session-history-events__toggle {
    margin-left: auto;
  }

  .session-history-run {
    border-radius: 12px;
    border: 1px solid rgba(148, 163, 184, 0.2);
    background: rgba(255, 255, 255, 0.03);
    padding: 10px 12px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    flex-wrap: wrap;
  }

  .session-history-run-title {
    font-size: 13px;
    font-weight: 700;
  }

  .session-history-run-meta {
    font-size: 12px;
    color: var(--muted);
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }

  @media (max-width: 900px) {
    .session-history-card__meta-grid {
      grid-template-columns: minmax(0, 1fr);
    }
  }
`;

const formatPlayTime = (totalSeconds: number) => {
  if (!Number.isFinite(totalSeconds) || totalSeconds <= 0) return "0m";
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  if (hours === 0) return `${minutes}m`;
  return `${hours}h ${minutes}m`;
};

const formatDate = (value: string | null) => {
  if (!value) return "Unknown";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString();
};

const formatEpochSeconds = (value: number | null | undefined) => {
  if (!value || value <= 0) return "-";
  const date = new Date(value * 1000);
  if (Number.isNaN(date.getTime())) return "-";
  return date.toLocaleString();
};

const formatEpochShort = (value: number | null | undefined) => {
  if (!value || value <= 0) return "-";
  const date = new Date(value * 1000);
  if (Number.isNaN(date.getTime())) return "-";
  return date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
};

const formatNumber = (value: unknown): string => {
  if (value === null || value === undefined) return "—";
  const numeric = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(numeric)) {
    if (numeric === Infinity) return "∞";
    if (numeric === -Infinity) return "-∞";
    return "—";
  }
  if (Number.isNaN(numeric)) return "—";
  return numeric.toLocaleString();
};

const formatSignedCurrency = (value: number | null | undefined) => {
  if (typeof value !== "number" || !Number.isFinite(value)) return "N/A";
  if (value > 0) return `+$${value.toLocaleString()}`;
  if (value < 0) return `-$${Math.abs(value).toLocaleString()}`;
  return "$0";
};

const SUCCESSFUL_MODERATION_STATUSES = new Set([
  "active",
  "applied",
  "completed",
  "delivered",
  "sent",
  "succeeded",
]);

const toEpochSecondsFromIso = (value: string | null | undefined): number | null => {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return Math.floor(date.getTime() / 1000);
};

const normalizeModerationStatus = (value: string | null | undefined) =>
  (value ?? "").trim().toLowerCase();

type ModerationTimelineSession = {
  id: number;
  gameSlug: string;
  serverId: string | null;
  joinedAt: number | null;
  leftAt: number | null;
};

const buildModerationTimelineEvents = (
  session: ModerationTimelineSession | null,
  playerId: number,
  commands: ModerationCommandRecord[]
): PlayerEvent[] => {
  if (!session || !Number.isFinite(playerId)) return [];

  const sessionStart = session.joinedAt ?? 0;
  const sessionEnd = session.leftAt ?? Math.floor(Date.now() / 1000);
  const sessionServerId = session.serverId;

  return commands
    .flatMap((command, index) => {
      const commandTs = toEpochSecondsFromIso(command.createdAt);
      if (!commandTs || commandTs < sessionStart || commandTs > sessionEnd) {
        return [];
      }
      if (
        sessionServerId &&
        command.serverId &&
        sessionServerId !== command.serverId
      ) {
        return [];
      }
      if (
        !SUCCESSFUL_MODERATION_STATUSES.has(
          normalizeModerationStatus(command.status)
        )
      ) {
        return [];
      }

      const events = [];
      if (command.targetUserId === playerId) {
        events.push({
          id: -1 * (commandTs * 1000 + index * 2 + 1),
          gameSlug: session.gameSlug,
          serverId: command.serverId,
          robloxUserId: playerId,
          playerId: null,
          sessionId: session.id,
          username: command.targetUsername,
          displayName: command.targetDisplayName,
          ts: commandTs,
          type: "moderation_action",
          category:
            command.action === "set_team_player" ? "team" : "other",
          value: null,
          payload: {
            moderationAction: command.action,
            moderationRole: "target",
            moderationServerId: command.serverId,
            moderationReason: command.reason,
            moderationMessage: command.message,
            moderationTeamName: command.teamName,
            moderationTargetUserId: command.targetUserId,
            moderationTargetUsername: command.targetUsername,
            moderationTargetDisplayName: command.targetDisplayName,
            moderationDestinationUserId: command.destinationUserId,
            moderationDestinationUsername: command.destinationUsername,
            moderationDestinationDisplayName: command.payload?.destinationDisplayName,
          },
        });
      }
      if (
        command.action === "teleport_player" &&
        command.destinationUserId === playerId
      ) {
        events.push({
          id: -1 * (commandTs * 1000 + index * 2 + 2),
          gameSlug: session.gameSlug,
          serverId: command.serverId,
          robloxUserId: playerId,
          playerId: null,
          sessionId: session.id,
          username: command.destinationUsername,
          displayName:
            (typeof command.payload?.destinationDisplayName === "string"
              ? command.payload.destinationDisplayName
              : null) ?? command.destinationUsername,
          ts: commandTs,
          type: "moderation_action",
          category: "other",
          value: null,
          payload: {
            moderationAction: command.action,
            moderationRole: "destination",
            moderationServerId: command.serverId,
            moderationReason: command.reason,
            moderationMessage: command.message,
            moderationTargetUserId: command.targetUserId,
            moderationTargetUsername: command.targetUsername,
            moderationTargetDisplayName: command.targetDisplayName,
            moderationDestinationUserId: command.destinationUserId,
            moderationDestinationUsername: command.destinationUsername,
            moderationDestinationDisplayName:
              (typeof command.payload?.destinationDisplayName === "string"
                ? command.payload.destinationDisplayName
                : null) ?? command.destinationUsername,
          },
        });
      }
      return events;
    })
    .sort((a, b) => a.ts - b.ts || a.id - b.id);
};

const humanizeKey = (value: string) => {
  if (!value) return "-";
  const cleaned = value.replace(/^wrap:/i, "").replace(/^bus:/i, "");
  const tokens = cleaned.split(":").filter(Boolean);
  const last = tokens[tokens.length - 1] ?? cleaned;
  const withSpaces = last
    .replace(/[_-]+/g, " ")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .trim();
  return withSpaces
    .split(" ")
    .map((part) => (part ? part[0].toUpperCase() + part.slice(1) : part))
    .join(" ");
};

const formatBusTitle = (key: string) => {
  const cleaned = key.replace(/^bus:/i, "");
  const parts = cleaned.split(":");
  const last = parts[parts.length - 1] ?? cleaned;
  const match = /^(\d+)(.*)$/.exec(last);
  if (match) {
    const suffix = match[2].trim();
    return `${match[1]}${suffix ? ` ${suffix}` : ""}`;
  }
  return humanizeKey(last);
};


const PlayerDetailPage: React.FC = () => {
  const { robloxUserId } = useParams<{ robloxUserId: string }>();
  const playerId = Number(robloxUserId);
  const gameSlug = useGameSlug();
  const location = useLocation();
  const navigate = useNavigate();
  const { user: authUser } = useAuth();
  const { data, loading, error, refetch } = usePlayerDetail(robloxUserId ?? "");
  const { avatarUrl } = useAvatar(playerId);
  const { data: livePlayers, loading: liveLoading } = useLivePlayers();
  const { gameConfig } = useGame();
  const cashLogQuery = usePlayerCashLog(playerId, 500);
  const entitlementsQuery = usePlayerEntitlements(playerId);
  const catalogQuery = useEntitlementsCatalog();
  const isSupervisorPlus =
    authUser?.permissions?.isSupervisor || authUser?.permissions?.isAdmin;
  const [showModHistory, setShowModHistory] = useState(false);
  const modHistoryQuery = useModerationHistory(
    showModHistory && robloxUserId ? robloxUserId : null
  );
  const moderationCommandsQuery = useModerationCommandHistory(gameSlug, {
    enabled: Boolean(isSupervisorPlus && Number.isFinite(playerId)),
    limit: 250,
  });
  const [selectedServerId, setSelectedServerId] = useState<string | null>(null);
  const [showAllEntitlements, setShowAllEntitlements] = useState(false);
  const [cashPage, setCashPage] = useState(1);
  const [cashPageSize, setCashPageSize] = useState(10);
  const [activeRouteRunId, setActiveRouteRunId] = useState<string | null>(null);
  const [selectedRouteRunId, setSelectedRouteRunId] = useState<string | null>(null);
  const [sessionCursor, setSessionCursor] = useState<string | null>(null);
  const [loadedSessions, setLoadedSessions] = useState<PlayerSession[]>([]);
  const [selectedSessionId, setSelectedSessionId] = useState<number | null>(null);
  const defaultRunSelectionRef = useRef<string | null>(null);
  const prevCurrentRunIdRef = useRef<string | null | undefined>(undefined);
  const routeRunsQuery = useRouteRuns(selectedServerId, Number.isFinite(playerId) ? playerId : null, 24);
  const { data: currentRouteRun, isFetched: currentRouteRunFetched } = useCurrentRouteRun(
    selectedServerId,
    Number.isFinite(playerId) ? playerId : null
  );
  const { data: selectedRouteRunDetail } = useRouteRun(activeRouteRunId, {
    enabled: activeRouteRunId !== null && currentRouteRun?.id !== activeRouteRunId,
    refetchIntervalMs: false,
  });
  const playerSessionsQuery = usePlayerSessions(
    Number.isFinite(playerId) ? playerId : null,
    50,
    sessionCursor
  );
  const sessionDetailQuery = usePlayerSessionDetail(
    Number.isFinite(playerId) ? playerId : null,
    selectedSessionId
  );
  const currentRunSelection = resolveCurrentRunSelection(currentRouteRun);
  const filteredRouteRuns = useMemo(
    () => (routeRunsQuery.data ?? []).filter((run) => shouldIncludeRunInRouteRunsList(run)),
    [routeRunsQuery.data]
  );

  useEffect(() => {
    const hash = location.hash.replace(/^#/, "").trim();
    const stateTarget =
      ((location.state as { scrollTarget?: string } | null)?.scrollTarget ?? "")
        .trim();
    const targetId = hash || stateTarget;
    if (!targetId || !Number.isFinite(playerId)) return;
    const frame = window.requestAnimationFrame(() => {
      const el = document.getElementById(targetId);
      if (!el) return;
      el.scrollIntoView({ block: "start", behavior: "smooth" });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [location.hash, location.state, playerId]);
  const runContextKey =
    selectedServerId && Number.isFinite(playerId) ? `${selectedServerId}:${playerId}` : null;

  useEffect(() => {
    if (data?.currentServer?.id) {
      setSelectedServerId(data.currentServer.id);
    }
  }, [data?.currentServer?.id]);

  useEffect(() => {
    setCashPage(1);
  }, [playerId, cashPageSize]);

  useEffect(() => {
    setActiveRouteRunId(null);
    setSelectedRouteRunId(null);
    defaultRunSelectionRef.current = null;
    prevCurrentRunIdRef.current = undefined;
  }, [runContextKey]);

  useEffect(() => {
    setSessionCursor(null);
    setLoadedSessions([]);
    setSelectedSessionId(null);
  }, [playerId]);

  useEffect(() => {
    if (!runContextKey) return;
    if (!currentRouteRunFetched) return;
    if (defaultRunSelectionRef.current === runContextKey) return;
    setActiveRouteRunId(currentRunSelection.activeRouteRunId);
    setSelectedRouteRunId(currentRunSelection.selectedRouteRunId);
    defaultRunSelectionRef.current = runContextKey;
  }, [currentRouteRunFetched, currentRunSelection, runContextKey]);

  useEffect(() => {
    if (!runContextKey) return;
    if (!currentRouteRunFetched) return;
    const nextRunId = currentRunSelection.activeRouteRunId;
    const previousRunId = prevCurrentRunIdRef.current;
    prevCurrentRunIdRef.current = nextRunId;
    if (previousRunId === undefined || previousRunId === nextRunId) return;
    setActiveRouteRunId(nextRunId);
    setSelectedRouteRunId(currentRunSelection.selectedRouteRunId);
  }, [currentRouteRunFetched, currentRunSelection, runContextKey]);

  const liveServerForPlayer = useMemo(() => {
    if (!livePlayers?.servers?.length || !Number.isFinite(playerId)) return null;
    return livePlayers.servers.find((server) =>
      (server.players || []).some((p) => p.userId === playerId)
    );
  }, [livePlayers, playerId]);

  const livePlayer = useMemo(() => {
    if (!liveServerForPlayer) return null;
    return (liveServerForPlayer.players || []).find((p) => p.userId === playerId) ?? null;
  }, [liveServerForPlayer, playerId]);

  useEffect(() => {
    if (!selectedServerId && liveServerForPlayer) {
      setSelectedServerId(liveServerForPlayer.serverId);
    }
  }, [liveServerForPlayer, selectedServerId]);

  useEffect(() => {
    const nextSessions = playerSessionsQuery.data?.sessions ?? [];
    if (nextSessions.length === 0) {
      if (sessionCursor === null) {
        setLoadedSessions([]);
      }
      return;
    }
    setLoadedSessions((current) => {
      const merged = sessionCursor === null ? [] : [...current];
      const seenIds = new Set(merged.map((session) => session.id));
      nextSessions.forEach((session) => {
        if (!seenIds.has(session.id)) {
          merged.push(session);
          seenIds.add(session.id);
        }
      });
      return merged;
    });
  }, [playerSessionsQuery.data, sessionCursor]);

  const cashRows = useMemo(() => cashLogQuery.data ?? [], [cashLogQuery.data]);
  const sortedCashRows = useMemo(
    () => [...cashRows].sort((a, b) => b.ts - a.ts),
    [cashRows]
  );
  const cashRowsWithDelta = useMemo(
    () =>
      sortedCashRows.map((row, idx) => {
        const next = sortedCashRows[idx + 1];
        const delta = next ? row.cash - next.cash : null;
        return { row, delta };
      }),
    [sortedCashRows]
  );
  const totalCashPages = useMemo(
    () => Math.max(1, Math.ceil(sortedCashRows.length / cashPageSize)),
    [sortedCashRows.length, cashPageSize]
  );
  const pagedCashRows = useMemo(() => {
    const start = (cashPage - 1) * cashPageSize;
    const end = start + cashPageSize;
    return cashRowsWithDelta.slice(start, end);
  }, [cashPage, cashPageSize, cashRowsWithDelta]);
  useEffect(() => {
    setCashPage((current) => (current > totalCashPages ? totalCashPages : current));
  }, [totalCashPages]);
  const cashChartData = useMemo(() => {
    return [...cashRows]
      .slice()
      .sort((a, b) => a.ts - b.ts)
      .map((row) => ({ t: row.ts, cash: row.cash }));
  }, [cashRows]);

  const catalogBuses = useMemo(() => {
    if (catalogQuery.data?.buses?.length) {
      return catalogQuery.data.buses.map((bus) => ({
        key: bus.key,
        name: bus.name ?? formatBusTitle(bus.key),
        wraps: (bus.wraps ?? []).map((wrap) => ({
          key: wrap.key,
          name: wrap.name ?? humanizeKey(wrap.key),
          busKey: wrap.busKey ?? bus.key,
        })),
      })) as CatalogBus[];
    }
    return entitlementsCatalog;
  }, [catalogQuery.data]);

  const entitlementMap = useMemo(() => {
    const map = new Map<string, { owned: boolean; access: boolean; lastChangedAt?: number }>();
    entitlementsQuery.data?.buses?.forEach((bus) => {
      map.set(bus.key, {
        owned: bus.owned,
        access: bus.access,
        lastChangedAt: bus.lastChangedAt,
      });
    });
    entitlementsQuery.data?.wraps?.forEach((wrap) => {
      if (wrap.key === "wrap:ALL:No Wrap") return;
      map.set(wrap.key, {
        owned: wrap.owned,
        access: wrap.access,
        lastChangedAt: wrap.lastChangedAt,
      });
    });
    return map;
  }, [entitlementsQuery.data]);

  const mergedEntitlements = useMemo(() => {
    const filteredCatalog = catalogBuses.filter((bus) => {
      const lowered = bus.key.toLowerCase();
      const name = bus.name.toLowerCase();
      if (lowered.includes("unassigned") || name.includes("unassigned")) return false;
      return true;
    });
    return filteredCatalog.map((bus) => {
      const busEntitlement = entitlementMap.get(bus.key);
      const mergedBus = {
        ...bus,
        owned: busEntitlement?.owned ?? false,
        access: busEntitlement?.access ?? false,
        lastChangedAt: busEntitlement?.lastChangedAt,
      };
      const mergedWraps = bus.wraps
        .filter((wrap) => wrap.key !== "wrap:ALL:No Wrap")
        .map((wrap) => {
        const wrapEntitlement = entitlementMap.get(wrap.key);
        return {
          ...wrap,
          owned: wrapEntitlement?.owned ?? false,
          access: wrapEntitlement?.access ?? false,
          lastChangedAt: wrapEntitlement?.lastChangedAt,
        };
      });
      return { bus: mergedBus, wraps: mergedWraps };
    });
  }, [catalogBuses, entitlementMap]);

  const visibleEntitlementGroups = useMemo(() => {
    if (showAllEntitlements) return mergedEntitlements;
    return mergedEntitlements
      .map((group) => ({
        ...group,
        wraps: group.wraps.filter((wrap) => wrap.owned || wrap.access),
      }))
      .filter((group) => group.bus.owned || group.bus.access || group.wraps.length > 0);
  }, [mergedEntitlements, showAllEntitlements]);

  useEffect(() => {
    if (selectedSessionId !== null) return;
    const preferredId = data?.currentSession?.id ?? loadedSessions[0]?.id ?? null;
    if (preferredId !== null) {
      setSelectedSessionId(preferredId);
    }
  }, [data?.currentSession?.id, loadedSessions, selectedSessionId]);

  const selectedSession = useMemo(
    () =>
      sessionDetailQuery.data?.session ??
      loadedSessions.find((session) => session.id === selectedSessionId) ??
      null,
    [loadedSessions, selectedSessionId, sessionDetailQuery.data?.session]
  );
  const selectedSessionModerationEvents = useMemo(
    () =>
      buildModerationTimelineEvents(
        selectedSession,
        playerId,
        moderationCommandsQuery.data ?? []
      ),
    [moderationCommandsQuery.data, playerId, selectedSession]
  );
  const mergedSessionEvents = useMemo(
    () =>
      [...(sessionDetailQuery.data?.events ?? []), ...selectedSessionModerationEvents].sort(
        (a, b) => a.ts - b.ts || a.id - b.id
      ),
    [selectedSessionModerationEvents, sessionDetailQuery.data?.events]
  );
  const currentSessionModerationCount = useMemo(
    () =>
      buildModerationTimelineEvents(
        data?.currentSession
          ? {
              id: data.currentSession.id,
              gameSlug,
              serverId: data.currentSession.serverId ?? data.currentServer?.id ?? null,
              joinedAt: data.currentSession.joinedAt ?? null,
              leftAt: null,
            }
          : null,
        playerId,
        moderationCommandsQuery.data ?? []
      ).length,
    [
      data?.currentServer?.id,
      data?.currentSession,
      gameSlug,
      moderationCommandsQuery.data,
      playerId,
    ]
  );

  const activeRouteRunDetail = useMemo(
    () =>
      activeRouteRunId
        ? currentRouteRun?.id === activeRouteRunId
          ? currentRouteRun
          : selectedRouteRunDetail ?? null
        : null,
    [activeRouteRunId, currentRouteRun, selectedRouteRunDetail]
  );

  const isViewingHistoricRun = Boolean(
    activeRouteRunId &&
      activeRouteRunDetail &&
      currentRouteRun?.id !== activeRouteRunDetail.id
  );

  const liveRouteCode = useMemo(() => {
    const value = livePlayer?.routeCode ?? data?.currentStats?.routeCode ?? null;
    return typeof value === "string" && value.trim().length > 0 ? value.trim() : null;
  }, [data?.currentStats?.routeCode, livePlayer?.routeCode]);

  const fallbackRoutedRouteCode = useMemo(() => {
    const candidates = [
      activeRouteRunDetail?.route_code ?? null,
      currentRouteRun?.route_code ?? null,
      livePlayer?.routeCode ?? null,
      data?.currentStats?.routeCode ?? null,
      ...filteredRouteRuns.map((run) => run.route_code ?? null),
    ];

    for (const candidate of candidates) {
      if (isRoutedRouteCode(candidate)) {
        return String(candidate).trim();
      }
    }

    return null;
  }, [
    activeRouteRunDetail?.route_code,
    currentRouteRun?.route_code,
    data?.currentStats?.routeCode,
    filteredRouteRuns,
    livePlayer?.routeCode,
  ]);

  const liveCurrentStop = useMemo(() => {
    const value = livePlayer?.currentStopCode ?? data?.currentStats?.currentStop ?? null;
    return typeof value === "string" && value.trim().length > 0 ? value.trim() : null;
  }, [data?.currentStats?.currentStop, livePlayer?.currentStopCode]);

  const liveNextStop = useMemo(() => {
    const value = livePlayer?.nextStop ?? data?.currentStats?.nextStop ?? null;
    return typeof value === "string" && value.trim().length > 0 ? value.trim() : null;
  }, [data?.currentStats?.nextStop, livePlayer?.nextStop]);

  const liveOrderedStops = useMemo(() => {
    const rawStops = Array.isArray(livePlayer?.orderedRouteStops)
      ? livePlayer.orderedRouteStops
      : getFallbackOrderedStopsForRoute(liveRouteCode) ?? [];
    return rawStops
      .map((stop) => (typeof stop === "string" ? stop.trim() : ""))
      .filter((stop) => stop.length > 0);
  }, [livePlayer?.orderedRouteStops, liveRouteCode]);

  const selectedRouteCode = useMemo(() => {
    const activeRouteCode = activeRouteRunDetail?.route_code ?? null;
    if (isRoutedRouteCode(activeRouteCode)) {
      return String(activeRouteCode).trim();
    }

    if (isRoutedRouteCode(liveRouteCode)) {
      return liveRouteCode;
    }

    const isActuallyFreedriving = livePlayer?.freedriveEnabled === true;
    if (isActuallyFreedriving && isFreeDriveRouteCode(liveRouteCode)) {
      return "0";
    }

    return fallbackRoutedRouteCode;
  }, [
    activeRouteRunDetail?.route_code,
    fallbackRoutedRouteCode,
    livePlayer?.freedriveEnabled,
    liveRouteCode,
  ]);

  const selectedRouteStops = useMemo(() => {
    if (!selectedRouteCode) return [];
    if (!isViewingHistoricRun) return liveOrderedStops;
    return (
      getFallbackOrderedStopsForRoute(selectedRouteCode)?.filter(
        (stop) => typeof stop === "string" && stop.trim().length > 0
      ) ?? []
    );
  }, [isViewingHistoricRun, liveOrderedStops, selectedRouteCode]);

  const routeProgressSnapshot = useMemo(() => {
    if (isViewingHistoricRun && activeRouteRunDetail) {
      return buildRouteProgressFromHistoricRun({
        orderedStops: selectedRouteStops,
        points: activeRouteRunDetail.points,
        fallbackWorldBounds: gameConfig.worldBounds,
      });
    }
    return buildRouteProgressFromLiveData({
      routeCode: selectedRouteCode,
      orderedStops: selectedRouteStops,
      currentStop: liveCurrentStop,
      nextStop: liveNextStop,
    });
  }, [
    activeRouteRunDetail,
    gameConfig.worldBounds,
    isViewingHistoricRun,
    liveCurrentStop,
    liveNextStop,
    selectedRouteCode,
    selectedRouteStops,
  ]);

  const selectedRouteTitle = useMemo(
    () =>
      selectedRouteStops.length >= 2
        ? `${selectedRouteStops[0]} to ${selectedRouteStops[selectedRouteStops.length - 1]}`
        : null,
    [selectedRouteStops]
  );

  const nextSessionCursor = playerSessionsQuery.data?.nextCursor ?? null;
  const handleLoadMoreSessions = useCallback(() => {
    if (nextSessionCursor) {
      setSessionCursor(nextSessionCursor);
    }
  }, [nextSessionCursor]);

  const combinedStyles = `${globalStyles}\n${playerDetailStyles}`;

  if (loading) {
    return (
      <div className="dashboard">
        <style>{globalStyles}</style>
        <p className="muted" style={{ textAlign: "center" }}>
          Loading player...
        </p>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="dashboard">
        <style>{globalStyles}</style>
        <p className="muted" style={{ textAlign: "center" }}>
          {error || "Player not found."}
        </p>
        <div style={{ display: "flex", justifyContent: "center", marginTop: 12 }}>
          <button className="view-map" onClick={() => navigate("/players")}>
            Back to players
          </button>
          <button className="view-map" style={{ marginLeft: 8 }} onClick={() => refetch()}>
            Retry
          </button>
        </div>
      </div>
    );
  }

  const color = nameColorForPlayer({
    groupRank: data.groupRank,
    role: data.currentStats?.role ?? null,
    hasAccount: data.hasAccount,
  });
  const isOnline = data.isOnline && !!data.currentServer;
  const onlineChip = isOnline
    ? `Online - ${data.currentServer?.name || data.currentServer?.id || "-"}`
    : `Offline - Last seen ${formatDate(data.lastSeenAt)}`;

  return (
    <AppShell
      headerProps={{
        activeTab: "players",
        showLiveDot: true,
        liveLabel: liveLoading ? "Syncing" : "Live",
        title: "Player detail",
      }}
      styles={combinedStyles}
    >
      <div style={{ marginBottom: 12 }}>
        <button className="view-map" onClick={() => navigate("/players")}>
          Back to players
        </button>
      </div>

      <section className="panel">
        <div className="panel-header" style={{ alignItems: "center" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
            <Avatar
              src={avatarUrl ?? ""}
              alt={`${data.displayName} avatar`}
              className="avatar"
              style={{ width: 72, height: 72, borderRadius: 18 }}
            />
            <div>
              <h2 style={{ margin: 0, color: color ?? "inherit" }}>{data.displayName}</h2>
              <p className="muted small" style={{ marginTop: 4 }}>
                <a
                  href={`https://www.roblox.com/users/${data.robloxUserId}/profile`}
                  target="_blank"
                  rel="noreferrer"
                  className="username-link"
                >
                  @{data.username}
                </a>
              </p>
              <p className="muted small">{groupRankLabel(data.groupRank)}</p>
              <p className="muted small">
                Dashboard account: {data.hasAccount ? "Linked" : "Not linked"}
              </p>
              <div style={{ display: "flex", gap: 8, marginTop: 8, flexWrap: "wrap" }}>
                <span className="pill">Rank {data.groupRank}</span>
                <span
                  className="pill"
                  style={{
                    background: isOnline ? "rgba(34,197,94,0.15)" : "rgba(148,163,184,0.2)",
                    color: isOnline ? "#22c55e" : "inherit",
                  }}
                >
                  {onlineChip}
                </span>
                {isOnline && data.currentServer?.id && (
                  <button
                    className="view-map"
                    onClick={() => {
                      navigate("/", {
                        state: createDashboardPlayerState(
                          data.robloxUserId,
                          data.currentServer!.id,
                          { centerOnPlayer: true }
                        ),
                      });
                    }}
                  >
                    View server
                  </button>
                )}
                {isOnline && data.currentServer?.placeId && data.currentServer?.jobId && (
                  <button
                    className="join-button"
                    onClick={() => {
                      const url = buildJoinUrl(data.currentServer?.placeId, data.currentServer?.jobId);
                      if (url) window.location.href = url;
                    }}
                  >
                    Join server
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      {isSupervisorPlus && (
        <section className="panel" style={{ marginTop: 16 }}>
          <div className="panel-header" style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <h3 style={{ margin: 0 }}>Moderation History</h3>
            <button
              className="view-map"
              style={{ display: "inline-flex", alignItems: "center", gap: 4 }}
              onClick={() => setShowModHistory((v) => !v)}
            >
              <Shield size={14} />
              {showModHistory ? "Hide" : "Show"} History
            </button>
          </div>
          {showModHistory && (
            <div style={{ marginTop: 12 }}>
              {modHistoryQuery.isLoading ? (
                <p className="muted small">Loading moderation history...</p>
              ) : modHistoryQuery.error ? (
                <p className="inline-error">{modHistoryQuery.error.message}</p>
              ) : !modHistoryQuery.data?.moderations?.length ? (
                <p className="muted small">No moderation history for this player.</p>
              ) : (
                <table className="detail-table">
                  <thead>
                    <tr>
                      <th>Case</th>
                      <th>Moderator</th>
                      <th>Punishment</th>
                      <th>Reason</th>
                      <th>Date</th>
                    </tr>
                  </thead>
                  <tbody>
                    {modHistoryQuery.data.moderations.map((mod) => (
                      <tr key={mod.caseId}>
                        <td>#{mod.caseId}</td>
                        <td>{mod.moderatorName}</td>
                        <td>{mod.punishment}</td>
                        <td style={{ maxWidth: 200, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={mod.reason}>
                          {mod.reason}
                        </td>
                        <td style={{ whiteSpace: "nowrap" }}>
                          {new Date(mod.createdAt).toLocaleDateString()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}
        </section>
      )}

      <div className="role-grid">
        <div className="role-card">
          <p className="muted small">Total play time</p>
          <h3>{formatPlayTime(data.totalPlayTimeSeconds)}</h3>
        </div>
        <div className="role-card">
          <p className="muted small">Last cash</p>
          <h3>{formatNumber(data.lastCash)}</h3>
        </div>
        <div className="role-card">
          <p className="muted small">Group rank</p>
          <h3>{data.groupRank}</h3>
        </div>
        <div className="role-card">
          <p className="muted small">Last seen</p>
          <h3>{formatDate(data.lastSeenAt)}</h3>
        </div>
      </div>

      {isOnline && data.currentStats && (() => {
        const lp = livePlayer;
        const isBusOperator =
          (lp?.team?.trim() || data.currentStats.role || "").toLowerCase() ===
          "bus operator";
        const liveBusRaw = lp?.bus ?? null;
        const prettyBus =
          prettifyBusName(liveBusRaw)?.replace(/^bus\s+/i, "") ?? null;
        const busImgSrc = isViewingHistoricRun ? null : getBusImageSrc(liveBusRaw);
        const busLabel = isViewingHistoricRun
          ? activeRouteRunDetail?.vehicle ?? "Historic vehicle"
          : prettyBus ?? "Unknown Bus";
        const vehicleVal = isViewingHistoricRun
          ? activeRouteRunDetail?.vehicle ?? "N/A"
          : lp?.vehicle == null || lp.vehicle === ""
            ? "N/A"
            : String(lp.vehicle);
        const speedVal = isViewingHistoricRun
          ? null
          : typeof lp?.speed === "number"
            ? lp.speed
            : typeof lp?.speedMph === "number"
              ? lp.speedMph
              : null;
        const milesVal =
          typeof lp?.gameMiles === "number"
            ? lp.gameMiles
            : typeof lp?.miles === "number"
              ? lp.miles
              : typeof data.currentStats.miles === "number"
                ? data.currentStats.miles
                : null;
        const cashVal = lp?.cash ?? data.currentStats.cash ?? null;
        const roleVal = lp?.team?.trim() || data.currentStats.role || "Unknown";
        const rankVal = lp?.rank?.trim() || String(data.groupRank);
        const serviceStatus = isViewingHistoricRun
          ? "Historic run"
          : typeof lp?.freedriveEnabled === "boolean"
            ? lp.freedriveEnabled
              ? "Freedrive"
              : "On-duty"
            : "N/A";
        const sessionJoinedAt = data.currentSession?.joinedAt ?? null;
        const sessionDurationSeconds =
          sessionJoinedAt && sessionJoinedAt > 0
            ? Math.max(0, Math.floor(Date.now() / 1000) - sessionJoinedAt)
            : 0;
        const serverId = data.currentServer?.id ?? selectedServerId ?? "";
        const showBackToCurrentRun =
          selectedRouteRunId !== null &&
          (selectedRouteRunId !== currentRunSelection.selectedRouteRunId ||
            activeRouteRunId !== currentRunSelection.activeRouteRunId);

        return (
          <PlayerLiveSessionPanel
            serverName={data.currentServer?.name || data.currentServer?.id || "-"}
            sessionJoinedAt={sessionJoinedAt}
            sessionDurationSeconds={sessionDurationSeconds}
            sessionEventCount={
              (data.currentSession?.eventCount ?? 0) + currentSessionModerationCount
            }
            sessionRouteCount={data.currentSession?.routeCount ?? 0}
            isBusOperator={isBusOperator}
            isViewingHistoricRun={isViewingHistoricRun}
            busImgSrc={busImgSrc}
            busLabel={busLabel}
            roleVal={roleVal}
            rankVal={rankVal}
            cashVal={cashVal}
            speedVal={speedVal}
            milesVal={milesVal}
            routeVal={selectedRouteCode || "N/A"}
            vehicleVal={vehicleVal}
            serviceStatus={serviceStatus}
            currentStopName={routeProgressSnapshot.currentStop ?? liveCurrentStop}
            nextStopName={routeProgressSnapshot.nextStop ?? liveNextStop}
            selectedRouteCode={selectedRouteCode}
            selectedRouteTitle={selectedRouteTitle}
            routeProgressSnapshot={routeProgressSnapshot}
            activeRouteRunDetail={activeRouteRunDetail}
            filteredRouteRuns={filteredRouteRuns}
            routeRunsLoading={routeRunsQuery.isLoading}
            routeRunsError={Boolean(routeRunsQuery.error)}
            selectedRouteRunId={selectedRouteRunId}
            showBackToCurrentRun={showBackToCurrentRun}
            formatEpochSeconds={formatEpochSeconds}
            formatPlayTime={formatPlayTime}
            formatNumber={formatNumber}
            onSelectRouteRun={(runId) => {
              if (!runId) {
                setActiveRouteRunId(currentRunSelection.activeRouteRunId);
                setSelectedRouteRunId(currentRunSelection.selectedRouteRunId);
                return;
              }
              setActiveRouteRunId(runId);
              setSelectedRouteRunId(runId);
            }}
            onBackToCurrentRun={() => {
              setActiveRouteRunId(currentRunSelection.activeRouteRunId);
              setSelectedRouteRunId(currentRunSelection.selectedRouteRunId);
            }}
            onStopClick={(stopName) => {
              navigate("/", {
                state: createDashboardStopState(stopName, serverId || null, {
                  centerOnStop: true,
                }),
              });
            }}
          />
        );
      })()}

      <SessionHistorySection
        sessions={loadedSessions}
        selectedSessionId={selectedSessionId}
        selectedSession={selectedSession}
        sessionEvents={mergedSessionEvents}
        sessionRouteRuns={sessionDetailQuery.data?.routeRuns ?? []}
        sessionsLoading={playerSessionsQuery.isLoading}
        sessionsError={playerSessionsQuery.error?.message ?? null}
        sessionDetailLoading={sessionDetailQuery.isLoading}
        sessionDetailError={sessionDetailQuery.error?.message ?? null}
        nextCursor={nextSessionCursor}
        isFetchingMore={playerSessionsQuery.isFetching}
        formatDate={formatDate}
        formatEpochSeconds={formatEpochSeconds}
        formatPlayTime={formatPlayTime}
        formatNumber={formatNumber}
        formatSignedCurrency={formatSignedCurrency}
        onLoadMore={handleLoadMoreSessions}
        onSelectSession={(sessionId) => setSelectedSessionId(sessionId)}
        onSelectPlayerEventPlayer={(robloxUserId) => navigate(`/players/${robloxUserId}`)}
        onOpenModerationAction={(preset) =>
          navigate("/staff", {
            state: createStaffControlCenterState(preset),
          })
        }
      />

      <section
        id="cash-log"
        className="panel"
        style={{ scrollMarginTop: 24 }}
      >
        <div className="panel-header">
          <div>
            <p className="muted small">Economy</p>
            <h3 style={{ margin: 0 }}>Cash Log</h3>
            <p className="muted">Recent cash snapshots and deltas.</p>
          </div>
        </div>
        {cashLogQuery.isLoading && <p className="muted">Loading cash log...</p>}
        {cashLogQuery.error && (
          <p className="inline-error">Unable to load cash log: {cashLogQuery.error.message}</p>
        )}
        {!cashLogQuery.isLoading && !cashLogQuery.error && (
          <>
            <div className="cash-chart">
              {cashChartData.length > 1 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={cashChartData}>
                    <XAxis
                      dataKey="t"
                      tickFormatter={(value) => formatEpochShort(Number(value))}
                      tick={{ fontSize: 11 }}
                    />
                    <YAxis tick={{ fontSize: 11 }} width={40} />
                    <Tooltip
                      labelFormatter={(value) => formatEpochSeconds(Number(value))}
                      formatter={(value: number) => value.toLocaleString()}
                    />
                    <Line type="monotone" dataKey="cash" stroke="#60a5fa" dot={false} />
                  </LineChart>
                </ResponsiveContainer>
              ) : (
                <p className="table-muted">Not enough cash history to chart.</p>
              )}
            </div>
            <table className="detail-table">
            <thead>
              <tr>
                <th>Cash</th>
                <th>Delta</th>
                <th>Source</th>
              </tr>
            </thead>
            <tbody>
              {pagedCashRows.map(({ row, delta }) => {
                const sign = delta && delta > 0 ? "+" : "";
                return (
                  <tr key={`${row.ts}-${row.cash}`}>
                    <td>
                      <div className="cash-cell">
                        <span className="cash-value">{formatNumber(row.cash)}</span>
                        <span className="cash-time">{formatEpochSeconds(row.ts)}</span>
                      </div>
                    </td>
                    <td>{delta === null ? "-" : `${sign}${formatNumber(delta)}`}</td>
                    <td>
                      <span className={`source-badge source-${row.source}`}>{row.source}</span>
                    </td>
                  </tr>
                );
              })}
              {cashRowsWithDelta.length === 0 && (
                <tr>
                  <td colSpan={3} className="table-muted">
                    No cash log entries found.
                  </td>
                </tr>
              )}
            </tbody>
            </table>
            <div className="cash-pagination">
              <div className="cash-page-controls">
                <button
                  className="cash-page-btn"
                  type="button"
                  onClick={() => setCashPage((page) => Math.max(1, page - 1))}
                  disabled={cashPage <= 1}
                >
                  Prev
                </button>
                <span className="table-muted">
                  Page {cashPage} of {totalCashPages}
                </span>
                <button
                  className="cash-page-btn"
                  type="button"
                  onClick={() =>
                    setCashPage((page) => Math.min(totalCashPages, page + 1))
                  }
                  disabled={cashPage >= totalCashPages}
                >
                  Next
                </button>
              </div>
              <label className="cash-page-controls">
                <span className="table-muted">Rows per page</span>
                <select
                  className="cash-page-select"
                  value={cashPageSize}
                  onChange={(event) => setCashPageSize(Number(event.target.value))}
                >
                  {[20, 50, 100, 200].map((size) => (
                    <option key={size} value={size}>
                      {size}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </>
        )}
      </section>

      <section className="panel">
        <div className="panel-header" style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div>
            <p className="muted small">Ownership</p>
            <h3 style={{ margin: 0 }}>Buses & Wraps</h3>
            <p className="muted">Entitlements grouped by bus model.</p>
          </div>
          <label className="entitlement-toggle">
            <input
              type="checkbox"
              checked={showAllEntitlements}
              onChange={(event) => setShowAllEntitlements(event.target.checked)}
            />
            Show all
          </label>
        </div>
        {entitlementsQuery.isLoading && <p className="muted">Loading entitlements...</p>}
        {entitlementsQuery.error && (
          <p className="inline-error">
            Unable to load entitlements: {entitlementsQuery.error.message}
          </p>
        )}
        {!entitlementsQuery.isLoading && !entitlementsQuery.error && (
          <div className="entitlement-stack">
            {visibleEntitlementGroups.map((group) => {
              const bus = group.bus;
              const wraps = group.wraps;
              const isBusUnowned = showAllEntitlements && !(bus.owned || bus.access);
              const ownershipLabel = bus.owned ? "Owned" : bus.access ? "Access" : "No access";
              const ownershipClass = bus.owned
                ? "ownership-owned"
                : bus.access
                  ? "ownership-access"
                  : "ownership-none";
              return (
                <div
                  key={bus.key}
                  className={`entitlement-group${isBusUnowned ? " entitlement-group-muted" : ""}`}
                >
                  <div className="entitlement-header">
                    <div>
                      <div className="entitlement-title">{bus.name}</div>
                      <div className="entitlement-subtitle">{bus.key}</div>
                    </div>
                    <div className="entitlement-meta">
                      <span className={`ownership-badge ${ownershipClass}`}>
                        {ownershipLabel}
                      </span>
                      {bus.lastChangedAt ? (
                        <span className="table-muted">
                          Last changed {formatEpochSeconds(bus.lastChangedAt)}
                        </span>
                      ) : null}
                    </div>
                  </div>
                  {wraps.length > 0 ? (
                    <div className="wrap-list">
                      {wraps.map((wrap) => {
                        const wrapOwnership = wrap.owned
                          ? "Owned"
                          : wrap.access
                            ? "Access"
                            : "No access";
                        const wrapClass = wrap.owned
                          ? "ownership-owned"
                          : wrap.access
                            ? "ownership-access"
                            : "ownership-none";
                        const wrapMuted =
                          (showAllEntitlements && !(wrap.owned || wrap.access)) || isBusUnowned;
                        return (
                          <div
                            key={wrap.key}
                            className={`wrap-row${wrapMuted ? " wrap-row-muted" : ""}`}
                          >
                            <span
                              className={`wrap-name ${
                                wrap.owned || wrap.access ? "" : "ownership-muted"
                              }`}
                            >
                              {wrap.name}
                            </span>
                            <div className="entitlement-meta">
                              <span className={`ownership-badge ${wrapClass}`}>
                                {wrapOwnership}
                              </span>
                              {wrap.lastChangedAt ? (
                                <span className="table-muted">
                                  Last changed {formatEpochSeconds(wrap.lastChangedAt)}
                                </span>
                              ) : null}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : null}
                </div>
              );
            })}
            {visibleEntitlementGroups.length === 0 && (
              <p className="table-muted">No entitlements found.</p>
            )}
          </div>
        )}
      </section>

    </AppShell>
  );
};

export default PlayerDetailPage;
