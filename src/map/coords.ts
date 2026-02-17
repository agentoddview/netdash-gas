import { WORLD_BOUNDS } from "./worldBounds";

export type MapExtent = {
  minLng: number;
  maxLng: number;
  minLat: number;
  maxLat: number;
};

export type WorldPoint = {
  x: number;
  z: number;
};

export type WorldBounds = {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
};

export type WorldToMapLinear = {
  xScale: number;
  xOffset: number;
  zScale: number;
  zOffset: number;
};

export type WorldToMapSample = {
  worldX: number;
  worldZ: number;
  mapX: number;
  mapY: number;
};

const MIN_LINEAR_SAMPLES = 8;
let stableWorldToMapLinear: WorldToMapLinear | null = null;

const hasSufficientSpread = (samples: WorldToMapSample[]) => {
  if (samples.length < MIN_LINEAR_SAMPLES) return false;
  const worldXValues = samples.map((sample) => sample.worldX);
  const worldZValues = samples.map((sample) => sample.worldZ);
  const mapXValues = samples.map((sample) => sample.mapX);
  const mapYValues = samples.map((sample) => sample.mapY);

  const worldXSpan = Math.max(...worldXValues) - Math.min(...worldXValues);
  const worldZSpan = Math.max(...worldZValues) - Math.min(...worldZValues);
  const mapXSpan = Math.max(...mapXValues) - Math.min(...mapXValues);
  const mapYSpan = Math.max(...mapYValues) - Math.min(...mapYValues);

  return worldXSpan > 100 && worldZSpan > 100 && mapXSpan > 0.02 && mapYSpan > 0.02;
};

const clamp01 = (value: number) => {
  if (Number.isNaN(value)) return 0;
  return Math.min(1, Math.max(0, value));
};

const clampLat = (value: number) => Math.max(-85, Math.min(85, value));

const mercatorYFromLat = (latDeg: number) => {
  const lat = (clampLat(latDeg) * Math.PI) / 180;
  return Math.log(Math.tan(Math.PI / 4 + lat / 2));
};

const latFromMercatorY = (y: number) => {
  return ((2 * Math.atan(Math.exp(y)) - Math.PI / 2) * 180) / Math.PI;
};

export const mapXYToLngLat = (mapX: number, mapY: number, extent: MapExtent): [number, number] => {
  const mx = clamp01(mapX);
  const my = clamp01(mapY);
  const lng = extent.minLng + mx * (extent.maxLng - extent.minLng);
  const yMin = mercatorYFromLat(extent.minLat);
  const yMax = mercatorYFromLat(extent.maxLat);
  const y = yMax - my * (yMax - yMin);
  const lat = latFromMercatorY(y);
  return [lng, lat];
};

const looksNormalizedMapPoint = (point: WorldPoint) =>
  point.x >= -0.25 &&
  point.x <= 1.25 &&
  point.z >= -0.25 &&
  point.z <= 1.25;

const fitLinear = (pairs: Array<{ x: number; y: number }>): { scale: number; offset: number } | null => {
  if (pairs.length < 2) return null;
  const n = pairs.length;
  const sumX = pairs.reduce((acc, pair) => acc + pair.x, 0);
  const sumY = pairs.reduce((acc, pair) => acc + pair.y, 0);
  const meanX = sumX / n;
  const meanY = sumY / n;

  let numerator = 0;
  let denominator = 0;
  for (const pair of pairs) {
    const dx = pair.x - meanX;
    numerator += dx * (pair.y - meanY);
    denominator += dx * dx;
  }
  if (Math.abs(denominator) < 1e-9) return null;
  const scale = numerator / denominator;
  const offset = meanY - scale * meanX;
  if (!Number.isFinite(scale) || !Number.isFinite(offset)) return null;
  return { scale, offset };
};

export const buildWorldToMapLinear = (
  samples: WorldToMapSample[]
): WorldToMapLinear | null => {
  if (samples.length < 2) return null;

  const xFit = fitLinear(
    samples.map((sample) => ({ x: sample.worldX, y: sample.mapX }))
  );
  const zFit = fitLinear(
    samples.map((sample) => ({ x: sample.worldZ, y: sample.mapY }))
  );

  if (!xFit || !zFit) return null;
  return {
    xScale: xFit.scale,
    xOffset: xFit.offset,
    zScale: zFit.scale,
    zOffset: zFit.offset,
  };
};

export const resolveStableWorldToMapLinear = (
  samples: WorldToMapSample[]
): WorldToMapLinear | null => {
  if (stableWorldToMapLinear) return stableWorldToMapLinear;
  if (!hasSufficientSpread(samples)) return null;
  const fitted = buildWorldToMapLinear(samples);
  if (!fitted) return null;
  stableWorldToMapLinear = fitted;
  return stableWorldToMapLinear;
};

export const worldToMapXY = (
  point: WorldPoint,
  opts?: {
    linear?: WorldToMapLinear | null;
    fallbackBounds?: WorldBounds | null;
  }
): [number, number] | null => {
  if (looksNormalizedMapPoint(point)) {
    return [clamp01(point.x), clamp01(point.z)];
  }

  const linear = opts?.linear ?? null;
  if (linear) {
    const mappedX = point.x * linear.xScale + linear.xOffset;
    const mappedY = point.z * linear.zScale + linear.zOffset;
    if (Number.isFinite(mappedX) && Number.isFinite(mappedY)) {
      return [clamp01(mappedX), clamp01(mappedY)];
    }
  }

  const bounds = opts?.fallbackBounds ?? null;
  const resolvedBounds = bounds ?? WORLD_BOUNDS;
  const spanX = Math.max(1e-6, resolvedBounds.maxX - resolvedBounds.minX);
  const spanZ = Math.max(1e-6, resolvedBounds.maxZ - resolvedBounds.minZ);
  const mappedX = (point.x - resolvedBounds.minX) / spanX;
  const mappedY = 1 - (point.z - resolvedBounds.minZ) / spanZ;
  return [clamp01(mappedX), clamp01(mappedY)];
};

export const worldToLngLat = (
  point: WorldPoint,
  extent: MapExtent,
  opts?: {
    linear?: WorldToMapLinear | null;
    fallbackBounds?: WorldBounds | null;
  }
): [number, number] | null => {
  const mapXY = worldToMapXY(point, opts);
  if (!mapXY) return null;
  return mapXYToLngLat(mapXY[0], mapXY[1], extent);
};
