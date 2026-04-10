import React from "react";
import type { Player } from "./dashboard";
import { getStaffHighlight } from "./dashboard";
import { ModActionButton } from "./components/moderation/ModActionButton";
import { nameColorForPlayer } from "./utils/nameColor";
import { Avatar } from "./components/Avatar";
import PlayerStats from "./components/PlayerStats";
import RouteProgressRing from "./components/RouteProgressRing";
import { buildRouteProgressFromLiveData } from "./routeProgress/routeProgress";

type PlayerRowProps = {
  player: Player;
  avatarUrl: (userId: number) => string;
  serverId: string;
  selected?: boolean;
  onSelect?: () => void;
  onUsernameClick?: () => void;
  profileLinkDisabled?: boolean;
  compact?: boolean;
  hideCurrentStop?: boolean;
};

const PlayerRow: React.FC<PlayerRowProps> = ({
  player,
  avatarUrl,
  serverId,
  selected,
  onSelect,
  onUsernameClick,
  profileLinkDisabled = false,
  compact = false,
  hideCurrentStop = false,
}) => {
  const { color: highlightColor, icon: roleIcon } = getStaffHighlight(player.rank);
  const nameColor =
    nameColorForPlayer({
      groupRank: player.rank ? Number(player.rank) : undefined,
      role: player.role,
    }) || highlightColor;
  const milesValue =
    typeof player.gameMiles === "number"
      ? player.gameMiles
      : typeof player.miles === "number"
        ? player.miles
        : 0;
  const speedSource =
    typeof player.speed === "number"
      ? player.speed
      : typeof player.speedMph === "number"
        ? player.speedMph
        : null;
  const vehicleDisplay = player.vehicle ?? null;
  const snapshot = buildRouteProgressFromLiveData({
    routeCode: player.routeCode ?? null,
    orderedStops: player.orderedRouteStops ?? null,
    currentStop: player.currentStopCode ?? null,
    nextStop: player.nextStop ?? null,
  });
  const routeLabel =
    player.routeCode === null ||
    player.routeCode === undefined ||
    player.routeCode === ""
      ? "N/A"
      : String(player.routeCode);
  const nextStopLabel =
    typeof player.nextStop === "string" && player.nextStop.trim().length > 0
      ? player.nextStop.trim()
      : "N/A";
  const cashLabel =
    typeof player.cash === "number" && Number.isFinite(player.cash)
      ? player.cash.toLocaleString()
      : "0";
  const busLabel =
    typeof player.bus === "string" && player.bus.trim().length > 0
      ? player.bus.trim()
      : "No bus";
  const vehicleLabel =
    vehicleDisplay === null || vehicleDisplay === undefined || vehicleDisplay === ""
      ? "No vehicle"
      : String(vehicleDisplay);

  if (compact) {
    const compactContent = (
      <>
        <div className="player-row-compact__identity">
          <Avatar
            src={avatarUrl(player.userId)}
            alt={`${player.username} avatar`}
            className="avatar"
          />
          <div className="player-row-compact__copy">
            <div className="player-row-compact__name-row">
              {profileLinkDisabled ? (
                <strong
                  className={`username-link ${selected ? "username-link--selected" : ""}`}
                  style={nameColor ? { color: nameColor } : undefined}
                >
                  {roleIcon ? <span className="role-icon" aria-hidden="true">{roleIcon}</span> : null}
                  {player.username}
                </strong>
              ) : (
                <button
                  type="button"
                  className={`username-link ${selected ? "username-link--selected" : ""}`}
                  style={nameColor ? { color: nameColor } : undefined}
                  onClick={(event) => {
                    event.stopPropagation();
                    if (onUsernameClick) {
                      onUsernameClick();
                    }
                  }}
                >
                  {roleIcon ? <span className="role-icon" aria-hidden="true">{roleIcon}</span> : null}
                  {player.username}
                </button>
              )}
              <span className="player-row-compact__route-pill">Route {routeLabel}</span>
            </div>
            <p className="player-row-compact__display">{player.displayName}</p>
            <div className="player-row-compact__primary-meta">
              <span className="player-row-compact__meta-pill">
                Next {nextStopLabel}
              </span>
              <span className="player-row-compact__meta-pill player-row-compact__meta-pill--cash">
                Cash {cashLabel}
              </span>
            </div>
            <div className="player-row-compact__secondary-meta">
              <span>{busLabel}</span>
              <span>Vehicle {vehicleLabel}</span>
            </div>
          </div>
        </div>
        <div className="player-row-compact__ring">
          <RouteProgressRing
            snapshot={snapshot}
            size={50}
            strokeWidth={7}
            label="Complete"
          />
        </div>
      </>
    );

    if (onSelect) {
      return (
        <div
          className={`player-row player-row--compact ${selected ? "player-row--selected" : ""}`}
          data-userid={player.userId}
          onClick={onSelect}
          role="button"
          tabIndex={0}
          onKeyDown={(event) => {
            if (event.key === "Enter" || event.key === " ") {
              event.preventDefault();
              onSelect();
            }
          }}
        >
          {compactContent}
        </div>
      );
    }

    return (
      <div
        className={`player-row player-row--compact ${selected ? "player-row--selected" : ""}`}
        data-userid={player.userId}
      >
        {compactContent}
      </div>
    );
  }

  return (
    <div
      className={`player-row ${selected ? "player-row--selected" : ""}`}
      data-userid={player.userId}
      onClick={onSelect}
      role={onSelect ? "button" : undefined}
      tabIndex={onSelect ? 0 : undefined}
      onKeyDown={
        onSelect
          ? (event) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                onSelect();
              }
            }
          : undefined
      }
    >
      <div className="player-row__summary">
        <div className="player-main">
          <Avatar src={avatarUrl(player.userId)} alt={`${player.username} avatar`} className="avatar" />
          <div className="player-main__copy">
            {profileLinkDisabled ? (
              <span
                className={`username-link ${selected ? "username-link--selected" : ""}`}
                style={nameColor ? { color: nameColor } : undefined}
              >
                {roleIcon ? <span className="role-icon" aria-hidden="true">{roleIcon}</span> : null}
                {player.username}
              </span>
            ) : (
              <button
                type="button"
                className={`username-link ${selected ? "username-link--selected" : ""}`}
                style={nameColor ? { color: nameColor } : undefined}
                onClick={(event) => {
                  event.stopPropagation();
                  if (onUsernameClick) {
                    onUsernameClick();
                  }
                }}
              >
                {roleIcon ? <span className="role-icon" aria-hidden="true">{roleIcon}</span> : null}
                {player.username}
              </button>
            )}
            <p className="muted small">{player.displayName}</p>
          </div>
        </div>
        <div className="player-actions">
          <ModActionButton player={player} serverId={serverId} />
        </div>
      </div>
      <PlayerStats
        miles={milesValue}
        cash={player.cash ?? null}
        vehicleId={vehicleDisplay}
        bus={player.bus ?? null}
        speedMph={speedSource}
        routeCode={player.routeCode ?? null}
        currentStopCode={player.currentStopCode ?? null}
        nextStop={player.nextStop ?? null}
        serviceName={player.freedriveEnabled ? "Freedrive" : null}
        hideCurrentStop={hideCurrentStop}
      />
    </div>
  );
};

export default PlayerRow;
