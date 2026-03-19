import React, { useMemo } from "react";
import { Bus } from "lucide-react";
import type { Player, Server } from "../dashboard";
import { shortenServerId } from "../dashboard";
import { useTheme } from "../ThemeContext";
import { prettifyBusName, getBusImageSrc } from "../utils/busImages";
import { isValidVehicle } from "../api/routeRuns";
import "./LiveBusMenu.css";

export type LiveBusMenuProps = {
  servers: Server[];
  onSelectPlayer: (userId: number, serverId: string) => void;
};

type BusEntry = {
  userId: number;
  displayName: string;
  username: string;
  serverId: string;
  bus: string;
  prettyBus: string;
  vehicle: string;
  routeCode: string | null;
  imageSrc: string | null;
};

type ServerBusGroup = {
  serverId: string;
  serverLabel: string;
  buses: BusEntry[];
};

const buildBusEntries = (servers: Server[]): ServerBusGroup[] => {
  const groups: ServerBusGroup[] = [];
  for (const server of servers) {
    const buses: BusEntry[] = [];
    for (const player of server.players ?? []) {
      if (!isValidVehicle(player.vehicle as string | null | undefined)) continue;
      const busRaw = player.bus ?? null;
      const pretty = prettifyBusName(busRaw);
      const vehicleStr =
        player.vehicle === null || player.vehicle === undefined || player.vehicle === ""
          ? "N/A"
          : String(player.vehicle);
      buses.push({
        userId: player.userId,
        displayName: player.displayName || player.username,
        username: player.username,
        serverId: server.serverId,
        bus: busRaw ?? "Unknown",
        prettyBus: pretty ?? "Unknown Bus",
        vehicle: vehicleStr,
        routeCode: player.routeCode ?? null,
        imageSrc: getBusImageSrc(busRaw),
      });
    }
    if (buses.length > 0) {
      groups.push({
        serverId: server.serverId,
        serverLabel: shortenServerId(server.serverId),
        buses,
      });
    }
  }
  return groups;
};

export const LiveBusMenu: React.FC<LiveBusMenuProps> = ({
  servers,
  onSelectPlayer,
}) => {
  const { theme } = useTheme();
  const groups = useMemo(() => buildBusEntries(servers), [servers]);
  const totalBuses = useMemo(() => groups.reduce((sum, g) => sum + g.buses.length, 0), [groups]);

  const rootClassName =
    theme === "light" ? "live-bus-menu live-bus-menu--light" : "live-bus-menu live-bus-menu--dark";

  return (
    <section className={rootClassName} aria-label="Live Bus Menu">
      <header className="live-bus-menu__header">
        <div>
          <p className="live-bus-menu__eyebrow">Fleet</p>
          <h3 className="live-bus-menu__title">Live Bus Menu</h3>
        </div>
        <span className="live-bus-menu__count">{totalBuses} active</span>
      </header>

      <div className="live-bus-menu__scroll">
        {groups.length === 0 ? (
          <div className="live-bus-menu__empty">
            <p className="live-bus-menu__empty-title">No active buses</p>
            <p className="live-bus-menu__empty-copy">
              Buses will appear here when players are driving vehicles in-game.
            </p>
          </div>
        ) : (
          groups.map((group) => (
            <section key={group.serverId} className="live-bus-menu__server-group">
              <p className="live-bus-menu__server-label">Server {group.serverLabel}</p>
              <div className="live-bus-menu__bus-list">
                {group.buses.map((entry) => (
                  <button
                    key={`${entry.serverId}-${entry.userId}`}
                    type="button"
                    className="live-bus-menu__bus-row"
                    onClick={() => onSelectPlayer(entry.userId, entry.serverId)}
                    title={`${entry.displayName} — ${entry.prettyBus}`}
                  >
                    <div className="live-bus-menu__bus-thumb">
                      {entry.imageSrc ? (
                        <img
                          className="live-bus-menu__bus-thumb-img"
                          src={entry.imageSrc}
                          alt={entry.prettyBus}
                        />
                      ) : (
                        <Bus size={18} className="live-bus-menu__bus-thumb-icon" />
                      )}
                    </div>
                    <div className="live-bus-menu__bus-info">
                      <span className="live-bus-menu__bus-model">{entry.prettyBus}</span>
                      <span className="live-bus-menu__bus-meta">
                        #{entry.vehicle}
                        {entry.routeCode ? ` · Rt ${entry.routeCode}` : ""}
                      </span>
                    </div>
                    <span className="live-bus-menu__bus-driver">{entry.displayName}</span>
                  </button>
                ))}
              </div>
            </section>
          ))
        )}
      </div>
    </section>
  );
};

export default LiveBusMenu;
