import stopsData from "../assets/stops.json";
import { mapXYToLngLat, type MapExtent } from "./coords";

type RawStop = {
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

const HALF_WIDTH_LNG = 0.05;
const FALLBACK_IMAGE_SIZE = { w: 15469, h: 9504 };

const clamp01 = (value: number) => Math.max(0, Math.min(1, value));
const clampLat = (value: number) => Math.max(-85, Math.min(85, value));

const mercatorYFromLat = (latDeg: number) => {
  const lat = (clampLat(latDeg) * Math.PI) / 180;
  return Math.log(Math.tan(Math.PI / 4 + lat / 2));
};

const latFromMercatorY = (value: number) =>
  ((2 * Math.atan(Math.exp(value)) - Math.PI / 2) * 180) / Math.PI;

const buildDefaultExtent = (): MapExtent => {
  const aspect = FALLBACK_IMAGE_SIZE.w / FALLBACK_IMAGE_SIZE.h;
  const centerY = mercatorYFromLat(0);
  const projectedWidth = (2 * HALF_WIDTH_LNG * Math.PI) / 180;
  const projectedHalfHeight = (projectedWidth / aspect) / 2;
  const maxLat = latFromMercatorY(centerY + projectedHalfHeight);
  const minLat = latFromMercatorY(centerY - projectedHalfHeight);
  return {
    minLng: -HALF_WIDTH_LNG,
    maxLng: HALF_WIDTH_LNG,
    minLat,
    maxLat,
  };
};

const DEFAULT_EXTENT = buildDefaultExtent();
const rawStops = stopsData as RawStop[];

const worldBounds = rawStops.reduce(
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

const spanX = Number.isFinite(worldBounds.maxX - worldBounds.minX)
  ? Math.max(1e-6, worldBounds.maxX - worldBounds.minX)
  : 1;
const spanZ = Number.isFinite(worldBounds.maxZ - worldBounds.minZ)
  ? Math.max(1e-6, worldBounds.maxZ - worldBounds.minZ)
  : 1;

export const STOPS_SOURCE_ID = "stops";
export const STOPS_LAYER_ID = "stops-layer";

export const stopsGeoJson: GeoJSON.FeatureCollection<GeoJSON.Point, StopFeatureProperties> = {
  type: "FeatureCollection",
  features: rawStops.map((stop) => {
    const mapX = clamp01((stop.x - worldBounds.minX) / spanX);
    const mapY = clamp01(1 - (stop.z - worldBounds.minZ) / spanZ);
    const [lng, lat] = mapXYToLngLat(mapX, mapY, DEFAULT_EXTENT);
    return {
      type: "Feature",
      geometry: {
        type: "Point",
        coordinates: [lng, lat],
      },
      properties: {
        name: stop.name,
        route: stop.route,
      },
    };
  }),
};
