import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Check, Copy, Crosshair, X } from "lucide-react";
import type { Player } from "../dashboard";
import { useTheme } from "../ThemeContext";
import { useAvatar } from "../hooks/useAvatar";
import { nameColorForPlayer } from "../utils/nameColor";
import { Avatar } from "./Avatar";
import "./LivePlayerMenu.css";

export type LivePlayerMenuProps = {
  player: Player | null;
  serverId?: string | null;
  serverLabel?: string | null;
  onViewPage: () => void;
  onCenterOnMap?: () => void;
  onClose?: () => void;
};

const hasValue = (value: string | null | undefined) => typeof value === "string" && value.trim().length > 0;

const formatBusName = (value: string | null | undefined): string | null => {
  if (!hasValue(value)) return null;
  const raw = (value ?? "").trim();
  const cleaned = raw.replace(/^bus:/i, "");
  const token = cleaned.split(":").filter(Boolean).at(-1) ?? cleaned;
  const spaced = token
    .replace(/[_-]+/g, " ")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .trim();
  if (!spaced) return raw;
  return spaced
    .split(/\s+/)
    .filter(Boolean)
    .map((segment) => (/[a-z]/.test(segment) ? `${segment.charAt(0).toUpperCase()}${segment.slice(1)}` : segment))
    .join(" ");
};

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

export const LivePlayerMenu: React.FC<LivePlayerMenuProps> = ({
  player,
  serverId,
  serverLabel,
  onViewPage,
  onCenterOnMap,
  onClose,
}) => {
  const { theme } = useTheme();
  const { avatarUrl, loading: avatarLoading } = useAvatar(player?.userId ?? null);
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
  const busValue = formatBusName(player?.bus) ?? "N/A";
  const roleValue = hasValue(player?.team) ? player?.team?.trim() : hasValue(player?.role) ? player?.role?.trim() : "N/A";
  const rankValue = hasValue(player?.rank) ? player?.rank?.trim() : "N/A";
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

      {!player ? (
        <div className="live-player-menu__empty">
          <p className="live-player-menu__empty-title">Select a player on the map to view details</p>
          <p className="live-player-menu__empty-copy">
            Click a map dot or any player row to open route, vehicle, location, and live stats.
          </p>
        </div>
      ) : (
        <>
          <section className="live-player-menu__hero">
            <div className="live-player-menu__profile">
              <Avatar
                src={avatarUrl}
                alt={`${player.username} avatar`}
                className={`live-player-menu__avatar${avatarLoading ? " live-player-menu__avatar--loading" : ""}`}
              />
              <div className="live-player-menu__name-wrap">
                <p className="live-player-menu__name" style={profileNameColor ? { color: profileNameColor } : undefined}>
                  {player.displayName || player.username}
                </p>
                <p className="live-player-menu__username">@{player.username}</p>
              </div>
            </div>
            <div className="live-player-menu__badges">
              <span className="live-player-menu__badge">Server {serverLabel || serverId || "N/A"}</span>
              <span className="live-player-menu__badge">Stop {stopCodeValue}</span>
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
              <p className="live-player-menu__tile-value">Vehicle {vehicleValue}</p>
              <p className="live-player-menu__tile-subtle">Bus {busValue}</p>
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

          <section className="live-player-menu__location">
            <div>
              <p className="live-player-menu__tile-label">Location</p>
              <p className="live-player-menu__location-row">
                Map {formatCoord(player.position?.mapX, 2)} / {formatCoord(player.position?.mapY, 2)}
              </p>
              <p className="live-player-menu__location-row">
                World {formatCoord(player.position?.worldX, 1)} / {formatCoord(player.position?.worldZ, 1)}
              </p>
            </div>
            {onCenterOnMap ? (
              <button
                type="button"
                className="live-player-menu__ghost-btn"
                onClick={onCenterOnMap}
                disabled={!hasMapCoordinates}
                title={!hasMapCoordinates ? "No map coordinates available" : "Center on map"}
              >
                <Crosshair size={14} />
                Center on Map
              </button>
            ) : null}
          </section>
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
    </section>
  );
};

export default LivePlayerMenu;
