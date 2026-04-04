import { useCallback } from "react";
import {
  listModerationCommands,
  type CreateModerationCommandInput,
  type ModerationCommandRecord,
} from "../api/moderation";
import { useCreateModerationCommand } from "./useModerationControl";
import { useNotification } from "../NotificationCenter";

const SUCCESS_STATUSES = new Set(["succeeded"]);

const FAILURE_STATUSES = new Set([
  "failed",
  "skipped",
  "rejected",
  "denied",
  "expired",
  "cancelled",
  "canceled",
  "revoked",
]);

const sleep = (ms: number) =>
  new Promise<void>((resolve) => {
    window.setTimeout(resolve, ms);
  });

const normalizeStatus = (value: string | null | undefined) =>
  (value ?? "").trim().toLowerCase();

const findCommandById = async (
  game: string,
  commandId: string
): Promise<ModerationCommandRecord | null> => {
  const commands = await listModerationCommands({ game, limit: 250 });
  return commands.find((command) => command.id === commandId) ?? null;
};

type SubmitOptions = {
  pendingTitle?: string;
  pendingMessage: string;
  successTitle?: string;
  successMessage?: (command: ModerationCommandRecord | null) => string;
  failureTitle?: string;
  failureMessage?: (command: ModerationCommandRecord | null, error?: Error | null) => string;
};

export function useModerationCommandSubmit(game: string) {
  const createCommand = useCreateModerationCommand(game);
  const notification = useNotification();

  const submitCommand = useCallback(
    async (
      input: Omit<CreateModerationCommandInput, "game">,
      options: SubmitOptions
    ) => {
      const notificationId = notification.show({
        tone: "pending",
        title: options.pendingTitle ?? "Sending...",
        message: options.pendingMessage,
        durationMs: null,
      });

      try {
        const response = await createCommand.mutateAsync(input);
        const commandId = response.commandId;

        if (!commandId) {
          notification.update(notificationId, {
            tone: "info",
            title: "Queued",
            message:
              options.pendingMessage ??
              response.message ??
              "Command queued. Live status is not available yet.",
            durationMs: 3200,
          });
          return response;
        }

        let matchedCommand: ModerationCommandRecord | null = null;
        const startedAt = Date.now();

        while (Date.now() - startedAt < 90_000) {
          matchedCommand = await findCommandById(game, commandId);
          const status = normalizeStatus(matchedCommand?.status ?? response.status);

          if (FAILURE_STATUSES.has(status)) {
            notification.update(notificationId, {
              tone: "error",
              title: options.failureTitle ?? "Failed",
              message:
                options.failureMessage?.(matchedCommand, null) ??
                matchedCommand?.error ??
                matchedCommand?.result ??
                "The moderation command failed.",
            });
            return response;
          }

          if (SUCCESS_STATUSES.has(status)) {
            notification.update(notificationId, {
              tone: "success",
              title: options.successTitle ?? "Successful",
              message:
                options.successMessage?.(matchedCommand) ??
                matchedCommand?.result ??
                response.message ??
                "The moderation command succeeded.",
            });
            return response;
          }

          await sleep(1500);
        }

        notification.update(notificationId, {
          tone: "pending",
          title: "Still Pending",
          message:
            "The command is still pending in moderation history. It will switch to success only after the row reaches Succeeded.",
          durationMs: null,
        });
        return response;
      } catch (error) {
        notification.update(notificationId, {
          tone: "error",
          title: options.failureTitle ?? "Failed",
          message:
            options.failureMessage?.(null, error instanceof Error ? error : null) ??
            (error instanceof Error
              ? error.message
              : "Failed to submit the moderation command."),
        });
        throw error;
      }
    },
    [createCommand, game, notification]
  );

  return {
    submitCommand,
    isSubmitting: createCommand.isPending,
  };
}
