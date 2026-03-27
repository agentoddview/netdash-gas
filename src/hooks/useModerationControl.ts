import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  createModerationCommand,
  listModerationBans,
  listModerationCommands,
  revokeModerationBan,
  type CreateModerationCommandInput,
  type ModerationActionType,
  type ModerationBanRecord,
  type ModerationCommandCreateResponse,
  type ModerationCommandRecord,
} from "../api/moderation";

type QueryOptions = {
  enabled?: boolean;
  limit?: number;
};

const moderationKeys = {
  commands: (game: string, limit?: number) => ["moderation", "commands", game, limit] as const,
  bans: (game: string, limit?: number) => ["moderation", "bans", game, limit] as const,
};

export type { ModerationActionType, ModerationBanRecord, ModerationCommandRecord };

export function useModerationCommandHistory(game: string, options?: QueryOptions) {
  const enabled = options?.enabled ?? true;

  return useQuery<ModerationCommandRecord[], Error>({
    queryKey: moderationKeys.commands(game, options?.limit),
    queryFn: () =>
      listModerationCommands({
        game,
        limit: options?.limit,
      }),
    enabled: enabled && game.trim().length > 0,
    refetchInterval: 5000,
    staleTime: 2000,
  });
}

export function useModerationBans(game: string, options?: QueryOptions) {
  const enabled = options?.enabled ?? true;

  return useQuery<ModerationBanRecord[], Error>({
    queryKey: moderationKeys.bans(game, options?.limit),
    queryFn: () =>
      listModerationBans({
        game,
        limit: options?.limit,
      }),
    enabled: enabled && game.trim().length > 0,
    refetchInterval: 10000,
    staleTime: 5000,
  });
}

export function useCreateModerationCommand(game: string) {
  const queryClient = useQueryClient();

  return useMutation<
    ModerationCommandCreateResponse,
    Error,
    Omit<CreateModerationCommandInput, "game">
  >({
    mutationFn: (input) =>
      createModerationCommand({
        game,
        ...input,
      }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["moderation", "commands", game] }),
        queryClient.invalidateQueries({ queryKey: ["moderation", "bans", game] }),
      ]);
    },
  });
}

export function useRevokeModerationBan(game: string) {
  const queryClient = useQueryClient();

  return useMutation<void, Error, { banId: string }>({
    mutationFn: ({ banId }) =>
      revokeModerationBan({
        game,
        banId,
      }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["moderation", "commands", game] }),
        queryClient.invalidateQueries({ queryKey: ["moderation", "bans", game] }),
      ]);
    },
  });
}
