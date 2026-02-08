export type MapExtent = {
  minLng: number;
  maxLng: number;
  minLat: number;
  maxLat: number;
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

