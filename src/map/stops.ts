// TODO: When adding a game without stops, check gameConfig.hasStops
// before loading stop data. When hasStops is false, the stop overlay
// and route guidance should gracefully hide/disable.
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
  stopName: string;
  name: string;
  routes: string[];
  routesText: string;
  isRouteStop?: boolean;
  routeStopColor?: "green" | "orange" | "grey" | null;
  routeCode?: string | null;
  isSelectedStop?: boolean;
  highlightSize?: number;
};

export const STOPS_SOURCE_ID = "netdash-stops-src";
export const STOPS_LAYER_ID = "netdash-stops-layer";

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
        stopName: stop.name,
        name: stop.name,
        routes,
        routesText,
        isRouteStop: false,
        routeStopColor: null,
        routeCode: null,
        isSelectedStop: false,
        highlightSize: 0,
      },
    });
  }

  return {
    type: "FeatureCollection",
    features,
  };
};
