import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Bus, Check, Copy, Crosshair, MapPin, X } from "lucide-react";
import { Link } from "react-router-dom";
import type { Player } from "../dashboard";
import { useTheme } from "../ThemeContext";
import { shouldIncludeRunInRouteRunsList } from "../api/routeRuns";
import { computeStopColorsFromLiveStops } from "../map/stopProgress";
import { getFallbackOrderedStopsForRoute } from "../map/routeStopOrdering";
import { useAvatar } from "../hooks/useAvatar";
import { useRouteRuns } from "../hooks/useRouteRuns";
import { getBusImageSrc, prettifyBusName } from "../utils/busImages";
import { nameColorForPlayer } from "../utils/nameColor";
import { Avatar } from "./Avatar";
import "./LivePlayerMenu.css";

export type LivePlayerMenuProps = {
  player: Player | null;
  serverId?: string | null;
  serverLabel?: string | null;
  selectedRouteRunId?: string | null;
  showBackToCurrentRun?: boolean;
  onViewPage: () => void;
  onCenterOnMap?: () => void;
  onSelectRouteRun?: (runId: string) => void;
  onBackToCurrentRun?: () => void;
  onSelectStop?: (stopName: string) => void;
  onClose?: () => void;
};

const hasValue = (value: string | null | undefined) => typeof value === "string" && value.trim().length > 0;

const formatCash = (value: number | null | undefined) => {
  if (typeof value !== "number" || !Number.isFinite(value)) return "N/A";
  return value.toLocaleString();
};

const formatCoord = (value: number | null | undefined, digits: number) => {
  if (typeof value !== "number" || !Number.isFinite(value)) return "N/A";
  return value.toFixed(digits);
};

const formatMiles = (value: number | null | undefined) => {
  if (typeof value !== "number" || !Number.isFinite(value)) return "N/A";
  return value.toFixed(2);
};

const formatMapPercent = (value: number | null | undefined) => {
  if (typeof value !== "number" || !Number.isFinite(value)) return "N/A";
  return `${Math.round(value * 100)}%`;
};

const formatRunDuration = (value: number | null | undefined) => {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) return "0m";
  const totalSeconds = Math.floor(value);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  if (hours > 0) return `${hours}h ${minutes}m`;
  return `${minutes}m`;
};

const stripLeadingBusWord = (value: string | null | undefined): string | null => {
  if (typeof value !== "string" || value.trim().length === 0) return null;
  return value.trim().replace(/^bus\s+/i, "");
};

export const LivePlayerMenu: React.FC<LivePlayerMenuProps> = ({
  player,
  serverId,
  serverLabel,
  selectedRouteRunId = null,
  showBackToCurrentRun = false,
  onViewPage,
  onCenterOnMap,
  onSelectRouteRun,
  onSelectStop,
  onBackToCurrentRun,
  onClose,
}) => {
  const { theme } = useTheme();
  const { avatarUrl, loading: avatarLoading } = useAvatar(player?.userId ?? null);
  const { data: routeRuns = [], isLoading: routeRunsLoading, error: routeRunsError } = useRouteRuns(
    serverId ?? null,
    player?.userId ?? null,
    24
  );
  const filteredRouteRuns = useMemo(
    () => routeRuns.filter((run) => shouldIncludeRunInRouteRunsList(run)),
    [routeRuns]
  );
  const [copied, setCopied] = useState(false);

  const profilePath = player ? `/players/${player.userId}` : "";
  const currentSpeed =
    typeof player?.speed === "number"
      ? player.speed
      : typeof player?.speedMph === "number"
        ? player.speedMph
        : null;
  const milesValue =
    typeof player?.gameMiles === "number"
      ? player.gameMiles
      : typeof player?.miles === "number"
        ? player.miles
        : null;
  const routeCodeValue = hasValue(player?.routeCode) ? player?.routeCode?.trim() : "N/A";
  const stopCodeValue = hasValue(player?.currentStopCode) ? player?.currentStopCode?.trim() : "N/A";
  const nextStopValue = hasValue(player?.nextStop) ? player?.nextStop?.trim() : "—";
  const serviceStatus =
    typeof player?.freedriveEnabled === "boolean"
      ? player.freedriveEnabled
        ? "Freedrive"
        : "Service"
      : hasValue(player?.status)
        ? player?.status?.trim()
        : "N/A";
  const vehicleValue = player?.vehicle === null || player?.vehicle === undefined || player.vehicle === ""
    ? "N/A"
    : String(player.vehicle);
  const prettyBusName = stripLeadingBusWord(prettifyBusName(player?.bus));
  const busValue = prettyBusName ?? "N/A";
  const busImageSrc = getBusImageSrc(player?.bus ?? null);
  const busWatermarkLabel = busValue === "N/A" ? "Unknown Bus" : busValue;
  const roleValue = hasValue(player?.team) ? player?.team?.trim() : hasValue(player?.role) ? player?.role?.trim() : "N/A";
  const rankValue = hasValue(player?.rank) ? player?.rank?.trim() : "N/A";
  const mapXPercent = formatMapPercent(player?.position?.mapX);
  const mapYPercent = formatMapPercent(player?.position?.mapY);
  const worldXValue = formatCoord(player?.position?.worldX, 1);
  const worldZValue = formatCoord(player?.position?.worldZ, 1);
  const hasMapCoordinates =
    typeof player?.position?.mapX === "number" &&
    Number.isFinite(player.position.mapX) &&
    typeof player?.position?.mapY === "number" &&
    Number.isFinite(player.position.mapY);

  const profileNameColor = useMemo(
    () =>
      nameColorForPlayer({
        groupRank: player?.rank ? Number(player.rank) : undefined,
        role: player?.role ?? null,
      }),
    [player?.rank, player?.role]
  );

  const orderedStops = useMemo<string[]>(() => {
    if (!player) return [];
    return (player.orderedRouteStops as string[] | null | undefined)
      ?? getFallbackOrderedStopsForRoute(player.routeCode ?? "")
      ?? [];
  }, [player]);

  const stopColors = useMemo(() => {
    if (orderedStops.length === 0) return null;
    return computeStopColorsFromLiveStops({
      routeStops: orderedStops,
      currentStop: player?.currentStopCode?.trim() || null,
      nextStop: player?.nextStop?.trim() || null,
    });
  }, [orderedStops, player?.currentStopCode, player?.nextStop]);

  const routeTitle = useMemo(() => {
    if (orderedStops.length < 2) return null;
    return `${orderedStops[0]} to ${orderedStops[orderedStops.length - 1]}`;
  }, [orderedStops]);

  const nextStopTrimmed = player?.nextStop?.trim() || null;
  const isDeadhead = stopColors?.isDeadheading === true && !!nextStopTrimmed;

  const handleCopyLink = useCallback(async () => {
    if (!profilePath) return;
    const absolutePath = `${window.location.origin}${profilePath}`;
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(absolutePath);
      setCopied(true);
      return;
    }
    const fallbackInput = document.createElement("textarea");
    fallbackInput.value = absolutePath;
    fallbackInput.style.position = "fixed";
    fallbackInput.style.opacity = "0";
    document.body.appendChild(fallbackInput);
    fallbackInput.select();
    document.execCommand("copy");
    document.body.removeChild(fallbackInput);
    setCopied(true);
  }, [profilePath]);

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 1600);
    return () => window.clearTimeout(timer);
  }, [copied]);

  useEffect(() => {
    if (!import.meta.env.DEV) return;
    if (!player?.bus) return;
    if (busImageSrc) return;
    console.debug("[bus] image missing", {
      raw: player.bus,
    });
  }, [busImageSrc, player?.bus]);

  const rootClassName =
    theme === "light" ? "live-player-menu live-player-menu--light" : "live-player-menu live-player-menu--dark";

  return (
    <section className={rootClassName} aria-label="Live Player Menu">
      <header className="live-player-menu__header">
        <div>
          <p className="live-player-menu__eyebrow">Selection</p>
          <h3 className="live-player-menu__title">Live Player Menu</h3>
        </div>
        {player ? (
          <div className="live-player-menu__header-actions">
            <button
              type="button"
              className="live-player-menu__icon-btn"
              onClick={() => void handleCopyLink()}
              title={copied ? "Link copied" : "Copy player link"}
              aria-label={copied ? "Link copied" : "Copy player link"}
            >
              {copied ? <Check size={15} /> : <Copy size={15} />}
            </button>
            {onClose ? (
              <button
                type="button"
                className="live-player-menu__icon-btn"
                onClick={onClose}
                title="Deselect player"
                aria-label="Deselect player"
              >
                <X size={15} />
              </button>
            ) : null}
          </div>
        ) : null}
      </header>

      <div className="live-player-menu__scroll">
        <div className="live-player-menu__scroll-content">
          {!player ? (
            <div className="live-player-menu__empty">
              <p className="live-player-menu__empty-title">Select a player on the map to view details</p>
              <p className="live-player-menu__empty-copy">
                Click a map dot or any player row to open route, vehicle, location, and live stats.
              </p>
            </div>
          ) : (
            <>
            <div className="live-player-menu__scroll-surface">
              <section className="busHero busHero--sticky" aria-label="Bus photo preview">
                {busImageSrc ? (
                  <img className="busHeroImg" src={busImageSrc} alt={busValue === "N/A" ? "Bus image" : `${busValue} bus`} />
                ) : (
                  <div className="busHeroPlaceholder">No bus image</div>
                )}
                <div className="busHeroWatermark" title={busWatermarkLabel}>
                  <Bus size={13} className="busHeroWatermarkIcon" />
                  <span className="busHeroWatermarkText">{busWatermarkLabel}</span>
                </div>
              </section>
            </div>

            <section className="live-player-menu__hero">
              <div className="live-player-menu__profile">
                <Avatar
                  src={avatarUrl}
                  alt={`${player.username} avatar`}
                  className={`live-player-menu__avatar${avatarLoading ? " live-player-menu__avatar--loading" : ""}`}
                />
                <div className="live-player-menu__name-wrap">
                  <Link to={profilePath} className="live-player-menu__name-link" style={profileNameColor ? { color: profileNameColor } : undefined}>
                    {player.displayName || player.username}
                  </Link>
                  <Link to={profilePath} className="live-player-menu__username-link">
                    @{player.username}
                  </Link>
                </div>
              </div>
              <div className="live-player-menu__badges">
                <span className="live-player-menu__badge">Server {serverLabel || serverId || "N/A"}</span>
                <span className="live-player-menu__badge">Current Stop: {stopCodeValue}</span>
                <span className="live-player-menu__badge">Next: {nextStopValue}</span>
              </div>
            </section>

            <section className="live-player-menu__tile-grid">
              <article className="live-player-menu__tile live-player-menu__tile--wide">
                <p className="live-player-menu__tile-label">Route</p>
                <p className="live-player-menu__tile-value">{routeCodeValue}</p>
                <p className="live-player-menu__tile-subtle">Status: {serviceStatus}</p>
              </article>
              <article className="live-player-menu__tile live-player-menu__tile--wide">
                <p className="live-player-menu__tile-label">Vehicle / Bus</p>
                <p className="live-player-menu__tile-value">{busValue}</p>
                <p className="live-player-menu__tile-subtle">Vehicle {vehicleValue}</p>
              </article>
            </section>

            <section className="live-player-menu__stats-grid">
              <article className="live-player-menu__tile">
                <p className="live-player-menu__tile-label">Speed</p>
                <p className="live-player-menu__tile-value">
                  {currentSpeed === null ? "N/A" : `${Math.round(currentSpeed)} mph`}
                </p>
              </article>
              <article className="live-player-menu__tile">
                <p className="live-player-menu__tile-label">Miles</p>
                <p className="live-player-menu__tile-value">{formatMiles(milesValue)}</p>
              </article>
              <article className="live-player-menu__tile">
                <p className="live-player-menu__tile-label">Cash</p>
                <p className="live-player-menu__tile-value">{formatCash(player.cash)}</p>
              </article>
              <article className="live-player-menu__tile">
                <p className="live-player-menu__tile-label">Role / Rank</p>
                <p className="live-player-menu__tile-value">{roleValue}</p>
                <p className="live-player-menu__tile-subtle">Rank {rankValue}</p>
              </article>
            </section>

            <section className="live-player-menu__position-card">
              <div className="live-player-menu__position-left">
                <p className="live-player-menu__position-label">
                  <MapPin size={14} />
                  Bus Position
                </p>
                <div className="live-player-menu__position-values">
                  <p className="live-player-menu__position-row">Map: {mapXPercent} / {mapYPercent}</p>
                  <p className="live-player-menu__position-row">World: {worldXValue}, {worldZValue}</p>
                </div>
              </div>
              {onCenterOnMap ? (
                <button
                  type="button"
                  className="live-player-menu__ghost-btn live-player-menu__ghost-btn--position"
                  onClick={onCenterOnMap}
                  disabled={!hasMapCoordinates}
                  title={!hasMapCoordinates ? "No map coordinates available" : "Center on map"}
                >
                  <Crosshair size={14} />
                  Center on Map
                </button>
              ) : null}
            </section>

            <section className="live-player-menu__runs-card">
              <div className="live-player-menu__runs-header">
                <p className="live-player-menu__runs-title">Route Runs (Last 24h)</p>
                {showBackToCurrentRun && onBackToCurrentRun ? (
                  <button
                    type="button"
                    className="live-player-menu__runs-back"
                    onClick={onBackToCurrentRun}
                  >
                    Back to Current Run
                  </button>
                ) : null}
              </div>
              {routeRunsLoading ? (
                <p className="live-player-menu__runs-muted">Loading route runs...</p>
              ) : null}
              {routeRunsError ? (
                <p className="live-player-menu__runs-muted">Unable to load route runs.</p>
              ) : null}
              {!routeRunsLoading && !routeRunsError && filteredRouteRuns.length === 0 ? (
                <p className="live-player-menu__runs-muted">No runs in the last 24 hours.</p>
              ) : null}
              {!routeRunsLoading && !routeRunsError && filteredRouteRuns.length > 0 ? (
                <div className="live-player-menu__runs-list">
                  {filteredRouteRuns.map((run) => {
                    const rowClassName =
                      run.id === selectedRouteRunId
                        ? "live-player-menu__runs-row live-player-menu__runs-row--active"
                        : "live-player-menu__runs-row";
                    return (
                      <button
                        key={run.id}
                        type="button"
                        className={rowClassName}
                        onClick={() => onSelectRouteRun?.(run.id)}
                      >
                        <span className="live-player-menu__runs-route">
                          {run.route_code || "Unknown route"}
                        </span>
                        <span className="live-player-menu__runs-meta">
                          {formatRunDuration(run.duration_s)}
                        </span>
                        <span className="live-player-menu__runs-meta">
                          {run.vehicle || "Unknown vehicle"}
                        </span>
                      </button>
                    );
                  })}
                </div>
              ) : null}
            </section>

            {orderedStops.length > 0 && stopColors && (
              <section className="live-player-menu__route-timeline" aria-label="Route timeline">
                <div className="live-player-menu__rt-header">
                  <div className="live-player-menu__rt-header-top">
                    {routeCodeValue !== "N/A" && (
                      <span className="live-player-menu__rt-badge">{routeCodeValue}</span>
                    )}
                    <p className="live-player-menu__rt-title">
                      {routeTitle ?? "Route"}
                    </p>
                  </div>
                </div>

                {isDeadhead ? (
                  <div className="live-player-menu__rt-next" style={{ background: "rgba(148, 163, 184, 0.08)", borderColor: "rgba(148, 163, 184, 0.2)" }}>
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#94a3b8" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/></svg>
                    <span style={{ color: "#94a3b8" }}>Deadheading to {nextStopTrimmed}.</span>
                  </div>
                ) : nextStopTrimmed ? (
                  <div className="live-player-menu__rt-next">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#fb923c" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/></svg>
                    <span>The next stop is {nextStopTrimmed}.</span>
                  </div>
                ) : null}

                <div className="live-player-menu__rt-list">
                  {orderedStops.map((stop, idx) => {
                    const color = stopColors.colors[idx] ?? "grey";
                    const prevColor = idx > 0 ? (stopColors.colors[idx - 1] ?? "grey") : color;
                    const nextColor = idx < orderedStops.length - 1 ? (stopColors.colors[idx + 1] ?? "grey") : color;
                    const topLineColor = idx === 0 ? "transparent" : (prevColor === "green" && color === "green" ? "green" : prevColor === "green" && color !== "green" ? "orange" : color === "green" ? "green" : "grey");
                    const bottomLineColor = idx === orderedStops.length - 1 ? "transparent" : (color === "green" && nextColor === "green" ? "green" : color === "green" && nextColor !== "green" ? "orange" : "grey");
                    const isCurrent = idx === stopColors.currentStopIndex;
                    const isNext = idx === stopColors.nextStopIndex;

                    return (
                      <div
                        key={`${stop}-${idx}`}
                        className="live-player-menu__rt-stop"
                        onClick={() => onSelectStop?.(stop)}
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") onSelectStop?.(stop); }}
                      >
                        <div className="live-player-menu__rt-line-col">
                          <div
                            className={`live-player-menu__rt-line-seg ${topLineColor === "transparent" ? "" : `live-player-menu__rt-line-${topLineColor}`}`}
                            style={topLineColor === "transparent" ? { background: "transparent" } : undefined}
                          />
                          <div className={`live-player-menu__rt-dot live-player-menu__rt-dot-${color}`} />
                          <div
                            className={`live-player-menu__rt-line-seg ${bottomLineColor === "transparent" ? "" : `live-player-menu__rt-line-${bottomLineColor}`}`}
                            style={bottomLineColor === "transparent" ? { background: "transparent" } : undefined}
                          />
                        </div>
                        <span className={`live-player-menu__rt-stop-name live-player-menu__rt-stop-name-${color}`}>
                          {stop}
                        </span>
                        {isCurrent && (
                          <span className="live-player-menu__rt-stop-status" style={{ color: "#22c55e" }}>Current</span>
                        )}
                        {isNext && !isCurrent && (
                          <span className="live-player-menu__rt-stop-status" style={{ color: "#fb923c" }}>Next</span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
            )}
            </>
          )}

          <footer className="live-player-menu__footer">
            <button
              type="button"
              className="live-player-menu__view-btn"
              onClick={onViewPage}
              disabled={!player}
            >
              View Page
            </button>
          </footer>
        </div>
      </div>
    </section>
  );
};

export default LivePlayerMenu;
