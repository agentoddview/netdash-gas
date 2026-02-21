import React, { useEffect, useMemo, useRef, useState } from "react";
import { isValidVehicle } from "../api/routeRuns";
import { useStopDetails } from "../hooks/useStopDetails";
import { useStopLookup } from "../hooks/useStopLookup";
import type { Player } from "../dashboard";
import { stopsWorld } from "../map/stops";
import {
  getFallbackOrderedStopsForRoute,
  isStopUnknown,
  normalizeRouteCode,
  normalizeStopNameKey,
} from "../map/routeStopOrdering";
import "./StopSelectMenu.css";

export type StopSelectBusSelection = {
  userId: number;
  serverId: string | null;
};

type StopSelectMenuProps = {
  serverId: string | null;
  selectedKind: "player" | "stop" | null;
  selectedStopName: string | null;
  players: Player[];
  onSelectStop: (stopName: string | null, options?: { centerMap?: boolean }) => void;
  onSelectBus: (selection: StopSelectBusSelection) => void;
};

type DistanceKind = "known" | "unknown";

type MatchedBus = {
  player: Player;
  routeCode: string;
  routeTitle: string | null;
  stopsAway: number | null;
  distanceKind: DistanceKind;
  currentIndex: number | null;
  targetIndex: number | null;
  unknownReason: string | null;
};

type RouteBusSection = {
  routeCode: string;
  routeTitle: string | null;
  upcoming: MatchedBus[];
  passed: MatchedBus[];
  unknownDistance: MatchedBus[];
};

const sortRouteCodes = (a: string, b: string) =>
  a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });

const compareUpcoming = (a: MatchedBus, b: MatchedBus) => {
  if (a.stopsAway === null && b.stopsAway === null) return a.player.username.localeCompare(b.player.username);
  if (a.stopsAway === null) return 1;
  if (b.stopsAway === null) return -1;
  if (a.stopsAway !== b.stopsAway) return a.stopsAway - b.stopsAway;
  return a.player.username.localeCompare(b.player.username);
};

const comparePassed = (a: MatchedBus, b: MatchedBus) => {
  if (a.stopsAway === null && b.stopsAway === null) return a.player.username.localeCompare(b.player.username);
  if (a.stopsAway === null) return 1;
  if (b.stopsAway === null) return -1;
  if (a.stopsAway !== b.stopsAway) return b.stopsAway - a.stopsAway;
  return a.player.username.localeCompare(b.player.username);
};

const getPlayerCurrentStop = (player: Player): string => {
  const directCurrentStop =
    typeof player.currentStopCode === "string" ? player.currentStopCode.trim() : "";
  if (directCurrentStop.length > 0) return directCurrentStop;
  const fallback = (player as Player & { currentStop?: string | null }).currentStop;
  return typeof fallback === "string" ? fallback.trim() : "";
};

const formatRouteLabel = (routeCode: string, routeTitle: string | null) => {
  if (routeTitle && routeTitle.trim().length > 0) {
    return `Route ${routeCode} - ${routeTitle}`;
  }
  return `Route ${routeCode}`;
};

const formatStopsAway = (bus: MatchedBus) => {
  if (bus.distanceKind === "unknown" || bus.stopsAway === null) return "Unknown distance";
  if (bus.stopsAway < 0) return `(${bus.stopsAway} stops)`;
  return `${bus.stopsAway} stops away`;
};

const StopSelectMenu: React.FC<StopSelectMenuProps> = ({
  serverId,
  selectedKind,
  selectedStopName,
  players,
  onSelectStop,
  onSelectBus,
}) => {
  const [query, setQuery] = useState(selectedStopName ?? "");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [showResults, setShowResults] = useState(false);
  const blurTimerRef = useRef<number | null>(null);

  useEffect(() => {
    setQuery(selectedStopName ?? "");
  }, [selectedStopName]);

  useEffect(() => {
    const trimmed = query.trim();
    const timer = window.setTimeout(() => setDebouncedQuery(trimmed), 180);
    return () => window.clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    return () => {
      if (blurTimerRef.current !== null) {
        window.clearTimeout(blurTimerRef.current);
      }
    };
  }, []);

  const lookupQuery = useStopLookup(debouncedQuery, selectedKind);
  const stopDetailsQuery = useStopDetails(selectedKind === "stop" ? selectedStopName : null, selectedKind);
  const lookupResults = lookupQuery.data ?? [];
  const stopDetails = stopDetailsQuery.data;

  const stopMetadataByKey = useMemo(() => {
    const next = new Map<string, { stopName: string; routeCodes: string[] }>();
    stopsWorld.forEach((stop) => {
      const key = normalizeStopNameKey(stop.name);
      if (!key) return;
      next.set(key, {
        stopName: stop.name,
        routeCodes: [...stop.routes].sort(sortRouteCodes),
      });
    });
    return next;
  }, []);

  const selectStop = (stopName: string, options?: { centerMap?: boolean }) => {
    const trimmed = stopName.trim();
    if (!trimmed) return;
    onSelectStop(trimmed, options);
    setQuery(trimmed);
    setShowResults(false);
  };

  const clearSelection = () => {
    setQuery("");
    onSelectStop(null);
    setShowResults(false);
  };

  const selectedStopLabel = stopDetails?.stopName ?? selectedStopName ?? null;
  const selectedStopKey = normalizeStopNameKey(selectedStopLabel);
  const hasStopSelection = selectedStopKey.length > 0;
  const selectedStopMetadata = selectedStopKey ? stopMetadataByKey.get(selectedStopKey) ?? null : null;
  const detailRouteTitles = new Map(
    (stopDetails?.routes ?? [])
      .filter((route) => route.routeCode.trim().length > 0)
      .map((route) => [route.routeCode.trim(), route.routeTitle ?? null] as const)
  );
  const stopRoutes = useMemo(() => {
    const fromMetadata = selectedStopMetadata?.routeCodes ?? [];
    const fromDetails = Array.from(detailRouteTitles.keys());
    const routeSet = new Set(
      [...fromMetadata, ...fromDetails]
        .map((route) => normalizeRouteCode(route))
        .filter((route): route is string => route !== null && route !== "0")
    );
    return Array.from(routeSet).sort(sortRouteCodes);
  }, [detailRouteTitles, selectedStopMetadata?.routeCodes]);

  const routeSections = useMemo<RouteBusSection[]>(() => {
    if (!hasStopSelection) return [];
    const sections: RouteBusSection[] = [];
    const debugRouteCounts: Record<string, number> = {};
    const debugFiltered: Array<{ player: string; routeCode: string; reason: string }> = [];

    stopRoutes.forEach((routeCode) => {
      const routeTitle = detailRouteTitles.get(routeCode) ?? null;
      const routeStops = getFallbackOrderedStopsForRoute(routeCode);
      const routeStopKeys = routeStops?.map((stopName) => normalizeStopNameKey(stopName)) ?? [];
      const targetIndex = routeStopKeys.length > 0 ? routeStopKeys.indexOf(selectedStopKey) : -1;

      const matchingRoutePlayers = players.filter((player) => {
        const playerRouteCode = normalizeRouteCode(player.routeCode);
        return playerRouteCode === routeCode;
      });
      debugRouteCounts[routeCode] = matchingRoutePlayers.length;

      const activeRoutePlayers = matchingRoutePlayers.filter((player) => {
        const vehicleValue =
          player.vehicle === null || player.vehicle === undefined ? null : String(player.vehicle).trim();
        const validVehicle = isValidVehicle(vehicleValue);
        if (!validVehicle) {
          if (import.meta.env.DEV) {
            debugFiltered.push({
              player: `${player.username} (${player.userId})`,
              routeCode,
              reason: "vehicle-invalid",
            });
          }
          return false;
        }

        const statusValue = typeof player.status === "string" ? player.status.trim().toLowerCase() : "";
        if (statusValue.length > 0 && statusValue !== "on-duty" && statusValue !== "on duty") {
          if (import.meta.env.DEV) {
            debugFiltered.push({
              player: `${player.username} (${player.userId})`,
              routeCode,
              reason: `status-not-on-duty: ${player.status}`,
            });
          }
          return false;
        }
        return true;
      });

      const buses: MatchedBus[] = activeRoutePlayers.map((player) => {
        const currentStopRaw = getPlayerCurrentStop(player);
        if (!routeStops || routeStops.length === 0) {
          return {
            player,
            routeCode,
            routeTitle,
            stopsAway: null,
            distanceKind: "unknown",
            currentIndex: null,
            targetIndex: null,
            unknownReason: "route-stops-missing",
          };
        }
        if (targetIndex < 0) {
          return {
            player,
            routeCode,
            routeTitle,
            stopsAway: null,
            distanceKind: "unknown",
            currentIndex: null,
            targetIndex: null,
            unknownReason: "selected-stop-not-on-route",
          };
        }

        if (isStopUnknown(currentStopRaw)) {
          const currentIndex = -1;
          return {
            player,
            routeCode,
            routeTitle,
            stopsAway: targetIndex - currentIndex,
            distanceKind: "known",
            currentIndex,
            targetIndex,
            unknownReason: null,
          };
        }

        const currentStopIndex = routeStopKeys.indexOf(normalizeStopNameKey(currentStopRaw));
        if (currentStopIndex < 0) {
          if (import.meta.env.DEV) {
            debugFiltered.push({
              player: `${player.username} (${player.userId})`,
              routeCode,
              reason: `current-stop-missing-in-route: ${currentStopRaw}`,
            });
          }
          return {
            player,
            routeCode,
            routeTitle,
            stopsAway: null,
            distanceKind: "unknown",
            currentIndex: null,
            targetIndex,
            unknownReason: "current-stop-not-on-route",
          };
        }

        return {
          player,
          routeCode,
          routeTitle,
          stopsAway: targetIndex - currentStopIndex,
          distanceKind: "known",
          currentIndex: currentStopIndex,
          targetIndex,
          unknownReason: null,
        };
      });

      if (buses.length === 0) return;
      const upcoming = buses
        .filter((bus) => bus.distanceKind === "known" && bus.stopsAway !== null && bus.stopsAway >= 0)
        .sort(compareUpcoming);
      const passed = buses
        .filter((bus) => bus.distanceKind === "known" && bus.stopsAway !== null && bus.stopsAway < 0)
        .sort(comparePassed);
      const unknownDistance = buses
        .filter((bus) => bus.distanceKind === "unknown")
        .sort((a, b) => a.player.username.localeCompare(b.player.username));

      sections.push({
        routeCode,
        routeTitle,
        upcoming,
        passed,
        unknownDistance,
      });
    });

    if (import.meta.env.DEV && hasStopSelection && sections.length === 0) {
      console.debug("[stop-select] no route buses", {
        selectedStopName: selectedStopLabel,
        stopRoutes,
        routeMatchedCounts: debugRouteCounts,
        filteredOut: debugFiltered,
        totalPlayersInServer: players.length,
      });
    }

    return sections;
  }, [
    detailRouteTitles,
    hasStopSelection,
    players,
    selectedStopKey,
    selectedStopLabel,
    stopRoutes,
  ]);

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = query.trim();
    if (!trimmed) return;
    const exactMatch = lookupResults.find(
      (entry) => entry.stopName.localeCompare(trimmed, undefined, { sensitivity: "accent" }) === 0
    );
    selectStop(exactMatch?.stopName ?? trimmed, { centerMap: true });
  };

  const serverMissing = !serverId || serverId.trim().length === 0;

  return (
    <section className="stop-select" aria-label="Stop Select">
      <div className="stop-select__header">
        <h3>Stop Select</h3>
        {hasStopSelection ? (
          <button type="button" className="stop-select__clear" onClick={clearSelection}>
            Clear
          </button>
        ) : null}
      </div>

      <form className="stop-select__search" onSubmit={handleSubmit}>
        <input
          type="text"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setShowResults(true);
          }}
          onFocus={() => setShowResults(true)}
          onBlur={() => {
            blurTimerRef.current = window.setTimeout(() => setShowResults(false), 120);
          }}
          placeholder="Search stop name..."
          aria-label="Search stop"
        />
        <button type="submit">Find</button>
      </form>

      {showResults && debouncedQuery.length > 0 ? (
        <div className="stop-select__results" role="listbox" aria-label="Stop results">
          {lookupQuery.isLoading ? <p className="muted small">Searching stops...</p> : null}
          {!lookupQuery.isLoading && lookupResults.length === 0 ? (
            <p className="muted small">No matching stops.</p>
          ) : null}
          {!lookupQuery.isLoading &&
            lookupResults.map((entry) => (
              <button
                key={entry.stopName}
                type="button"
                className="stop-select__result"
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => selectStop(entry.stopName)}
              >
                <span className="stop-select__result-name">{entry.stopName}</span>
                {entry.routeCodes.length > 0 ? (
                  <span className="stop-select__result-routes">
                    {entry.routeCodes.sort(sortRouteCodes).join(", ")}
                  </span>
                ) : null}
              </button>
            ))}
        </div>
      ) : null}

      {hasStopSelection ? (
        <article className="stop-select__details">
          <div className="stop-select__details-header">
            <p className="muted small">Selected Stop</p>
            <h4>{selectedStopLabel}</h4>
          </div>

          {stopRoutes.length > 0 ? (
            <div className="stop-select__routes">
              {stopRoutes.map((routeCode) => (
                <span key={routeCode} className="pill">
                  {formatRouteLabel(routeCode, detailRouteTitles.get(routeCode) ?? null)}
                </span>
              ))}
            </div>
          ) : (
            <p className="muted small">No route metadata available for this stop.</p>
          )}

          {serverMissing ? (
            <p className="muted small">Select a server to load active buses for this stop.</p>
          ) : null}
          {!serverMissing && routeSections.length === 0 ? (
            <p className="muted small">No active buses on routes servicing this stop.</p>
          ) : null}

          {!serverMissing && routeSections.length > 0 ? (
            <div className="stop-select__route-sections">
              {routeSections.map((section) => (
                <section key={section.routeCode} className="stop-select__route-section">
                  <p className="stop-select__route-title">
                    {formatRouteLabel(section.routeCode, section.routeTitle)}
                  </p>

                  {section.upcoming.length > 0 ? (
                    <div className="stop-select__bus-list">
                      {section.upcoming.map((bus) => (
                        <button
                          key={`${section.routeCode}-${bus.player.userId}`}
                          type="button"
                          className="stop-select__bus-row"
                          onClick={() =>
                            onSelectBus({
                              userId: bus.player.userId,
                              serverId,
                            })
                          }
                        >
                          <span className="stop-select__bus-name">
                            {(bus.player.displayName || bus.player.username).trim()}
                          </span>
                          <span className="stop-select__bus-away">{formatStopsAway(bus)}</span>
                        </button>
                      ))}
                    </div>
                  ) : (
                    <p className="muted small">No buses approaching this stop right now.</p>
                  )}

                  {section.unknownDistance.length > 0 ? (
                    <div className="stop-select__unknown">
                      <p className="muted small">Unknown distance</p>
                      <div className="stop-select__bus-list">
                        {section.unknownDistance.map((bus) => (
                          <button
                            key={`${section.routeCode}-unknown-${bus.player.userId}`}
                            type="button"
                            className="stop-select__bus-row stop-select__bus-row--unknown"
                            onClick={() =>
                              onSelectBus({
                                userId: bus.player.userId,
                                serverId,
                              })
                            }
                            title={bus.unknownReason ?? "Unknown distance"}
                          >
                            <span className="stop-select__bus-name">
                              {(bus.player.displayName || bus.player.username).trim()}
                            </span>
                            <span className="stop-select__bus-away">{formatStopsAway(bus)}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : null}

                  {section.passed.length > 0 ? (
                    <details className="stop-select__passed">
                      <summary>Passed ({section.passed.length})</summary>
                      <div className="stop-select__bus-list">
                        {section.passed.map((bus) => (
                          <button
                            key={`${section.routeCode}-passed-${bus.player.userId}`}
                            type="button"
                            className="stop-select__bus-row stop-select__bus-row--passed"
                            onClick={() =>
                              onSelectBus({
                                userId: bus.player.userId,
                                serverId,
                              })
                            }
                          >
                            <span className="stop-select__bus-name">
                              {(bus.player.displayName || bus.player.username).trim()}
                            </span>
                            <span className="stop-select__bus-away">{formatStopsAway(bus)}</span>
                          </button>
                        ))}
                      </div>
                    </details>
                  ) : null}
                </section>
              ))}
            </div>
          ) : null}
        </article>
      ) : (
        <p className="muted small">Select a stop to view route buses.</p>
      )}
    </section>
  );
};

export default StopSelectMenu;
