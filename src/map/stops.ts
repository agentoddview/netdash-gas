import stopsData from "../assets/stops.json";
import type { WorldBounds, WorldPoint } from "./coords";

export type Stop = {
  route: string;
  name: string;
  x: number;
  y: number;
  z: number;
};

type StopFeatureProperties = {
  name: string;
  route: string;
};

export const STOPS_SOURCE_ID = "stops";
export const STOPS_LAYER_ID = "stops-layer";

export const stopsWorld = stopsData as Stop[];

export const stopsWorldBounds: WorldBounds = stopsWorld.reduce(
  (acc, stop) => ({
    minX: Math.min(acc.minX, stop.x),
    maxX: Math.max(acc.maxX, stop.x),
    minZ: Math.min(acc.minZ, stop.z),
    maxZ: Math.max(acc.maxZ, stop.z),
  }),
  {
    minX: Number.POSITIVE_INFINITY,
    maxX: Number.NEGATIVE_INFINITY,
    minZ: Number.POSITIVE_INFINITY,
    maxZ: Number.NEGATIVE_INFINITY,
  }
);

const EMPTY_GEOJSON: GeoJSON.FeatureCollection<GeoJSON.Point, StopFeatureProperties> = {
  type: "FeatureCollection",
  features: [],
};

export const buildStopsGeoJson = (toLngLat: (point: WorldPoint) => [number, number] | null) => {
  if (stopsWorld.length === 0) return EMPTY_GEOJSON;

  const features: GeoJSON.Feature<GeoJSON.Point, StopFeatureProperties>[] = [];
  for (const stop of stopsWorld) {
    const lngLat = toLngLat({ x: stop.x, z: stop.z });
    if (!lngLat) continue;
    features.push({
      type: "Feature",
      geometry: {
        type: "Point",
        coordinates: lngLat,
      },
      properties: {
        name: stop.name,
        route: stop.route,
      },
    });
  }

  return {
    type: "FeatureCollection",
    features,
  } as GeoJSON.FeatureCollection<GeoJSON.Point, StopFeatureProperties>;
};
