import type { WorldBounds } from "./coords";

// These are the shared Roblox world extents used for map fallback projection.
export const MIN_X = -28500;
export const MAX_X = 15250;
export const MIN_Z = -11800;
export const MAX_Z = 15750;

export const WORLD_BOUNDS: WorldBounds = {
  minX: MIN_X,
  maxX: MAX_X,
  minZ: MIN_Z,
  maxZ: MAX_Z,
} as const;
