import stopsData from "../assets/stops.json";
import type { WorldPoint } from "./coords";

export type Stop = {
  name: string;
  routes: string[];
  x: number;
  y: number;
  z: number;
};

export type StopFeatureProperties = {
  name: string;
  routes: string[];
  routesText: string;
};

export type HighlightedRouteStopState = "passed" | "next" | "future";

export type HighlightedRouteStopFeatureProperties = {
  stopName: string;
  routeCode: string;
  state: HighlightedRouteStopState;
  hoverDetail: string;
};

export type StopSelectFeatureProperties = {
  stopName: string;
  hoverDetail: string;
};

export const STOPS_SOURCE_ID = "netdash-stops-src";
export const STOPS_LAYER_ID = "netdash-stops-layer";
export const HIGHLIGHTED_ROUTE_STOPS_SOURCE_ID = "netdash-route-stops-src";
export const HIGHLIGHTED_ROUTE_STOPS_LAYER_ID = "netdash-route-stops-layer";
export const STOP_SELECT_SOURCE_ID = "netdash-stop-select-src";
export const STOP_SELECT_LAYER_ID = "netdash-stop-select-layer";

export const stopsWorld = stopsData as Stop[];

const EMPTY_GEOJSON: GeoJSON.FeatureCollection<GeoJSON.Point, StopFeatureProperties> = {
  type: "FeatureCollection",
  features: [],
};

const sortRoutes = (routes: string[]) =>
  [...routes].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

export const buildStopsGeoJson = (
  toLngLat: (point: WorldPoint) => [number, number] | null
): GeoJSON.FeatureCollection<GeoJSON.Point, StopFeatureProperties> => {
  if (stopsWorld.length === 0) return EMPTY_GEOJSON;

  const features: GeoJSON.Feature<GeoJSON.Point, StopFeatureProperties>[] = [];
  for (const stop of stopsWorld) {
    const lngLat = toLngLat({ x: stop.x, z: stop.z });
    if (!lngLat) continue;

    const routes = sortRoutes(
      stop.routes.filter((route) => typeof route === "string" && route.trim().length > 0)
    );
    const routesText = routes.length > 0 ? routes.join(", ") : "Unknown";

    features.push({
      type: "Feature",
      geometry: {
        type: "Point",
        coordinates: lngLat,
      },
      properties: {
        name: stop.name,
        routes,
        routesText,
      },
    });
  }

  return {
    type: "FeatureCollection",
    features,
  };
};
