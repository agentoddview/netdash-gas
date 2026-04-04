import { createContext, useContext, useState, type ReactNode } from "react";

export interface GameConfig {
  slug: string;
  displayName: string;
  worldBounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  mapImagePath: string;
  routePathAssetPath: string;
  hasStops: boolean;
  hasBusImages: boolean;
}

export const GAME_CONFIGS: Record<string, GameConfig> = {
  bbs: {
    slug: "bbs",
    displayName: "Boston Bus Simulator",
    worldBounds: { minX: -24766.801, maxX: 14222.68, minZ: -9298.818, maxZ: 14650.899 },
    mapImagePath: "map/generated",
    routePathAssetPath: "RoutePaths",
    hasStops: true,
    hasBusImages: true,
  },
  // ── Add new games here when ready ──
};

interface GameContextValue {
  currentGame: string;
  gameConfig: GameConfig;
  setCurrentGame: (slug: string) => void;
  availableGames: GameConfig[];
}

const GameContext = createContext<GameContextValue | null>(null);

export function GameProvider({ children }: { children: ReactNode }) {
  const [currentGame, setCurrentGameRaw] = useState<string>(() => {
    return localStorage.getItem("netdash-game") || "bbs";
  });

  const setCurrentGame = (slug: string) => {
    if (GAME_CONFIGS[slug]) {
      localStorage.setItem("netdash-game", slug);
      setCurrentGameRaw(slug);
    }
  };

  const gameConfig = GAME_CONFIGS[currentGame] || GAME_CONFIGS.bbs;
  const availableGames = Object.values(GAME_CONFIGS);

  return (
    <GameContext.Provider value={{ currentGame, gameConfig, setCurrentGame, availableGames }}>
      {children}
    </GameContext.Provider>
  );
}

export function useGame() {
  const ctx = useContext(GameContext);
  if (!ctx) throw new Error("useGame must be used within GameProvider");
  return ctx;
}

export function useGameSlug(): string {
  return useGame().currentGame;
}

export function getGameConfigBySlug(slug: string): GameConfig {
  return GAME_CONFIGS[slug] || GAME_CONFIGS.bbs;
}

export function getGameWorldBounds(slug: string) {
  return getGameConfigBySlug(slug).worldBounds;
}
