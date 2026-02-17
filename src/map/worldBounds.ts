import type { WorldBounds } from "./coords";

// These are the shared Roblox world extents used for map fallback projection.
export const MIN_X = -24766.801;
export const MAX_X = 14222.68;
export const MIN_Z = -9298.818;
export const MAX_Z = 14650.899;

export const WORLD_BOUNDS: WorldBounds = {
  minX: MIN_X,
  maxX: MAX_X,
  minZ: MIN_Z,
  maxZ: MAX_Z,
} as const;
