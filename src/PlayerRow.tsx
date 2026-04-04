import React from "react";
import { Link } from "react-router-dom";
import type { Player } from "./dashboard";
import { getStaffHighlight } from "./dashboard";
import { ModActionButton } from "./components/moderation/ModActionButton";
import { nameColorForPlayer } from "./utils/nameColor";
import { Avatar } from "./components/Avatar";
import PlayerStats from "./components/PlayerStats";

type PlayerRowProps = {
  player: Player;
  avatarUrl: (userId: number) => string;
  serverId: string;
  selected?: boolean;
  onSelect?: () => void;
  profileLinkDisabled?: boolean;
};

const PlayerRow: React.FC<PlayerRowProps> = ({
  player,
  avatarUrl,
  serverId,
  selected,
  onSelect,
  profileLinkDisabled = false,
}) => {
  const { color: highlightColor, icon: roleIcon } = getStaffHighlight(player.rank);
  const nameColor =
    nameColorForPlayer({ groupRank: player.rank ? Number(player.rank) : undefined, role: player.role }) ||
    highlightColor;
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
      <div className="player-main">
        <Avatar src={avatarUrl(player.userId)} alt={`${player.username} avatar`} className="avatar" />
        <div>
          {profileLinkDisabled ? (
            <span
              className={`username-link ${selected ? "username-link--selected" : ""}`}
              style={nameColor ? { color: nameColor } : undefined}
            >
              {roleIcon && (
                <span className="role-icon" aria-hidden="true">
                  {roleIcon}
                </span>
              )}
              {player.username}
            </span>
          ) : (
            <Link
              to={`/players/${player.userId}`}
              className={`username-link ${selected ? "username-link--selected" : ""}`}
              style={nameColor ? { color: nameColor } : undefined}
              onClick={(event) => event.stopPropagation()}
            >
              {roleIcon && (
                <span className="role-icon" aria-hidden="true">
                  {roleIcon}
                </span>
              )}
              {player.username}
            </Link>
          )}
          <p className="muted small">{player.displayName}</p>
        </div>
      </div>
      <div className="player-actions">
        <ModActionButton player={player} serverId={serverId} />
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
      />
    </div>
  );
};

export default PlayerRow;
