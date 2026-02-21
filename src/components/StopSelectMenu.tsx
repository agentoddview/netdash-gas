import React, { useEffect, useMemo, useRef, useState } from "react";
import type { StopBusInfo } from "../api/stops";
import { useStopBuses } from "../hooks/useStopBuses";
import { useStopDetails } from "../hooks/useStopDetails";
import { useStopLookup } from "../hooks/useStopLookup";
import "./StopSelectMenu.css";

export type StopSelectBusSelection = {
  userId: number;
  serverId: string | null;
};

type StopSelectMenuProps = {
  serverId: string | null;
  selectedStopName: string | null;
  onSelectStop: (stopName: string | null) => void;
  onSelectBus: (selection: StopSelectBusSelection) => void;
};

type RouteSummary = {
  routeCode: string;
  routeTitle: string | null;
};

type RouteBusSection = {
  routeCode: string;
  routeTitle: string | null;
  upcoming: StopBusInfo[];
  passed: StopBusInfo[];
};

const sortRouteCodes = (a: string, b: string) =>
  a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });

const compareUpcomingBuses = (a: StopBusInfo, b: StopBusInfo) => {
  const aStopsAway = a.stopsAway;
  const bStopsAway = b.stopsAway;
  if (aStopsAway === null && bStopsAway === null) return a.username.localeCompare(b.username);
  if (aStopsAway === null) return 1;
  if (bStopsAway === null) return -1;
  if (aStopsAway !== bStopsAway) return aStopsAway - bStopsAway;
  return a.username.localeCompare(b.username);
};

const comparePassedBuses = (a: StopBusInfo, b: StopBusInfo) => {
  const aStopsAway = a.stopsAway;
  const bStopsAway = b.stopsAway;
  if (aStopsAway === null && bStopsAway === null) return a.username.localeCompare(b.username);
  if (aStopsAway === null) return 1;
  if (bStopsAway === null) return -1;
  if (aStopsAway !== bStopsAway) return bStopsAway - aStopsAway;
  return a.username.localeCompare(b.username);
};

const formatStopsAway = (stopsAway: number | null) => {
  if (stopsAway === null) return "Stops away unknown";
  if (stopsAway < 0) return `(${stopsAway} stops)`;
  return `${stopsAway} stops away`;
};

const formatRouteLabel = (routeCode: string, routeTitle: string | null) => {
  if (routeTitle && routeTitle.trim().length > 0) {
    return `Route ${routeCode} • ${routeTitle}`;
  }
  return `Route ${routeCode}`;
};

const StopSelectMenu: React.FC<StopSelectMenuProps> = ({
  serverId,
  selectedStopName,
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
    const next = query.trim();
    const timer = window.setTimeout(() => {
      setDebouncedQuery(next);
    }, 180);
    return () => window.clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    return () => {
      if (blurTimerRef.current !== null) {
        window.clearTimeout(blurTimerRef.current);
      }
    };
  }, []);

  const lookupQuery = useStopLookup(debouncedQuery);
  const stopDetailsQuery = useStopDetails(selectedStopName);
  const stopBusesQuery = useStopBuses(selectedStopName, serverId);
  const lookupResults = lookupQuery.data ?? [];
  const stopDetails = stopDetailsQuery.data;
  const stopBuses = stopBusesQuery.data ?? [];

  const routeSummaries = useMemo<RouteSummary[]>(() => {
    const routeByCode = new Map<string, RouteSummary>();
    const detailRoutes = stopDetails?.routes ?? [];
    detailRoutes.forEach((route) => {
      if (!route.routeCode) return;
      routeByCode.set(route.routeCode, {
        routeCode: route.routeCode,
        routeTitle: route.routeTitle,
      });
    });
    stopBuses.forEach((bus) => {
      const existing = routeByCode.get(bus.routeCode);
      if (!existing) {
        routeByCode.set(bus.routeCode, {
          routeCode: bus.routeCode,
          routeTitle: bus.routeTitle,
        });
        return;
      }
      if (!existing.routeTitle && bus.routeTitle) {
        routeByCode.set(bus.routeCode, {
          routeCode: bus.routeCode,
          routeTitle: bus.routeTitle,
        });
      }
    });
    return Array.from(routeByCode.values()).sort((a, b) => sortRouteCodes(a.routeCode, b.routeCode));
  }, [stopBuses, stopDetails?.routes]);

  const routeSections = useMemo<RouteBusSection[]>(() => {
    const busesByRoute = new Map<string, StopBusInfo[]>();
    stopBuses.forEach((bus) => {
      const key = bus.routeCode.trim();
      if (!key) return;
      const current = busesByRoute.get(key) ?? [];
      current.push(bus);
      busesByRoute.set(key, current);
    });

    const sections = routeSummaries
      .map((route) => {
        const allBuses = [...(busesByRoute.get(route.routeCode) ?? [])];
        if (allBuses.length === 0) return null;
        const upcoming = allBuses
          .filter((bus) => bus.stopsAway === null || bus.stopsAway >= 0)
          .sort(compareUpcomingBuses);
        const passed = allBuses
          .filter((bus) => bus.stopsAway !== null && bus.stopsAway < 0)
          .sort(comparePassedBuses);
        return {
          routeCode: route.routeCode,
          routeTitle: route.routeTitle,
          upcoming,
          passed,
        } satisfies RouteBusSection;
      })
      .filter((section): section is RouteBusSection => section !== null);

    return sections;
  }, [routeSummaries, stopBuses]);

  const selectStop = (stopName: string) => {
    const trimmed = stopName.trim();
    if (!trimmed) return;
    onSelectStop(trimmed);
    setQuery(trimmed);
    setShowResults(false);
  };

  const clearSelection = () => {
    setQuery("");
    onSelectStop(null);
    setShowResults(false);
  };

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = query.trim();
    if (!trimmed) return;
    const exactMatch = lookupResults.find(
      (entry) => entry.stopName.localeCompare(trimmed, undefined, { sensitivity: "accent" }) === 0
    );
    selectStop(exactMatch?.stopName ?? trimmed);
  };

  const selectedStopLabel = stopDetails?.stopName ?? selectedStopName ?? null;
  const hasStopSelection = typeof selectedStopLabel === "string" && selectedStopLabel.trim().length > 0;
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

      {stopDetailsQuery.error ? (
        <p className="muted small">Stop details unavailable right now.</p>
      ) : null}

      {hasStopSelection ? (
        <article className="stop-select__details">
          <div className="stop-select__details-header">
            <p className="muted small">Selected Stop</p>
            <h4>{selectedStopLabel}</h4>
          </div>

          {routeSummaries.length > 0 ? (
            <div className="stop-select__routes">
              {routeSummaries.map((route) => (
                <span key={route.routeCode} className="pill">
                  {formatRouteLabel(route.routeCode, route.routeTitle)}
                </span>
              ))}
            </div>
          ) : (
            <p className="muted small">No route metadata available for this stop.</p>
          )}

          {serverMissing ? (
            <p className="muted small">Select a server to load active buses for this stop.</p>
          ) : null}
          {!serverMissing && stopBusesQuery.isLoading ? (
            <p className="muted small">Loading buses...</p>
          ) : null}
          {!serverMissing && stopBusesQuery.error ? (
            <p className="muted small">Unable to load buses for this stop.</p>
          ) : null}
          {!serverMissing && !stopBusesQuery.isLoading && !stopBusesQuery.error && routeSections.length === 0 ? (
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
                          key={`${section.routeCode}-${bus.userId}-${bus.serverId ?? "current"}`}
                          type="button"
                          className="stop-select__bus-row"
                          onClick={() =>
                            onSelectBus({
                              userId: bus.userId,
                              serverId: bus.serverId ?? serverId ?? null,
                            })
                          }
                        >
                          <span className="stop-select__bus-name">
                            {bus.displayName ?? bus.username}
                          </span>
                          <span className="stop-select__bus-away">
                            {formatStopsAway(bus.stopsAway)}
                          </span>
                        </button>
                      ))}
                    </div>
                  ) : (
                    <p className="muted small">No buses approaching this stop right now.</p>
                  )}

                  {section.passed.length > 0 ? (
                    <details className="stop-select__passed">
                      <summary>Passed ({section.passed.length})</summary>
                      <div className="stop-select__bus-list">
                        {section.passed.map((bus) => (
                          <button
                            key={`${section.routeCode}-passed-${bus.userId}-${bus.serverId ?? "current"}`}
                            type="button"
                            className="stop-select__bus-row stop-select__bus-row--passed"
                            onClick={() =>
                              onSelectBus({
                                userId: bus.userId,
                                serverId: bus.serverId ?? serverId ?? null,
                              })
                            }
                          >
                            <span className="stop-select__bus-name">
                              {bus.displayName ?? bus.username}
                            </span>
                            <span className="stop-select__bus-away">
                              {formatStopsAway(bus.stopsAway)}
                            </span>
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
        <p className="muted small">Search and select a stop to highlight it and view route buses.</p>
      )}
    </section>
  );
};

export default StopSelectMenu;

