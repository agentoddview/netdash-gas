import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import * as staffApi from "../api/staff";

export function useActiveShifts() {
  return useQuery({
    queryKey: ["staff", "shifts", "active"],
    queryFn: staffApi.getActiveShifts,
    refetchInterval: 5000,
  });
}

export function useLeaderboard() {
  return useQuery({
    queryKey: ["staff", "leaderboard"],
    queryFn: staffApi.getLeaderboard,
    refetchInterval: 30000,
  });
}

export function useStartShift() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: staffApi.startShift,
    onSuccess: () => qc.invalidateQueries({ queryKey: ["staff", "shifts"] }),
  });
}

export function useEndShift() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: staffApi.endShift,
    onSuccess: () => qc.invalidateQueries({ queryKey: ["staff", "shifts"] }),
  });
}

export function useModerations(params: {
  robloxUser?: string;
  punishment?: string;
  limit?: number;
  offset?: number;
}) {
  return useQuery({
    queryKey: ["staff", "moderations", params],
    queryFn: () => staffApi.getModerations(params),
  });
}

export function useCreateModeration() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: staffApi.createModeration,
    onSuccess: () =>
      qc.invalidateQueries({ queryKey: ["staff", "moderations"] }),
  });
}

export function useEditModeration() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      caseId,
      data,
    }: {
      caseId: number;
      data: { punishment: string; reason: string };
    }) => staffApi.editModeration(caseId, data),
    onSuccess: () =>
      qc.invalidateQueries({ queryKey: ["staff", "moderations"] }),
  });
}

export function useDeleteModeration() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (caseId: number) => staffApi.deleteModeration(caseId),
    onSuccess: () =>
      qc.invalidateQueries({ queryKey: ["staff", "moderations"] }),
  });
}

export function useLoas(status?: string) {
  return useQuery({
    queryKey: ["staff", "loas", status],
    queryFn: () => staffApi.getLoas(status),
  });
}

export function useRequestLoa() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: staffApi.requestLoa,
    onSuccess: () => qc.invalidateQueries({ queryKey: ["staff", "loas"] }),
  });
}

export function useDecideLoa() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, decision }: { id: number; decision: string }) =>
      staffApi.decideLoa(id, decision),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["staff", "loas"] }),
  });
}

export function useEndLoaEarly() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => staffApi.endLoaEarly(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["staff", "loas"] }),
  });
}

export function useStrikes() {
  return useQuery({
    queryKey: ["staff", "strikes"],
    queryFn: staffApi.getStrikes,
  });
}

export function useIssueStrike() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: staffApi.issueStrike,
    onSuccess: () => qc.invalidateQueries({ queryKey: ["staff", "strikes"] }),
  });
}

export function useRemoveStrike() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: staffApi.removeStrike,
    onSuccess: () => qc.invalidateQueries({ queryKey: ["staff", "strikes"] }),
  });
}

export function useModStats(discordUserId: string | null) {
  return useQuery({
    queryKey: ["staff", "modstats", discordUserId],
    queryFn: () => staffApi.getModStats(discordUserId!),
    enabled: !!discordUserId,
  });
}

export function usePresence() {
  return useQuery({
    queryKey: ["staff", "presence"],
    queryFn: staffApi.getPresence,
    refetchInterval: 5000,
  });
}

export function useSupervisors() {
  return useQuery({
    queryKey: ["staff", "supervisors"],
    queryFn: staffApi.getSupervisors,
    staleTime: 60000,
  });
}

export function useModerationHistory(robloxId: string | null) {
  return useQuery({
    queryKey: ["staff", "moderation-history", robloxId],
    queryFn: () => staffApi.getModerationHistory(robloxId!),
    enabled: !!robloxId,
  });
}

export function useScheduledShifts(status?: string) {
  return useQuery({
    queryKey: ["staff", "scheduled-shifts", status],
    queryFn: () => staffApi.getScheduledShifts(status),
    refetchInterval: 15000,
  });
}

export function useCreateScheduledShift() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: staffApi.createScheduledShift,
    onSuccess: () =>
      qc.invalidateQueries({ queryKey: ["staff", "scheduled-shifts"] }),
  });
}

export function useCancelScheduledShift() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      messageId,
      notes,
    }: {
      messageId: string;
      notes?: string;
    }) => staffApi.cancelScheduledShift(messageId, notes),
    onSuccess: () =>
      qc.invalidateQueries({ queryKey: ["staff", "scheduled-shifts"] }),
  });
}

export function useDelayScheduledShift() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      messageId,
      newTime,
      notes,
    }: {
      messageId: string;
      newTime: string;
      notes?: string;
    }) => staffApi.delayScheduledShift(messageId, newTime, notes),
    onSuccess: () =>
      qc.invalidateQueries({ queryKey: ["staff", "scheduled-shifts"] }),
  });
}

export function useStopScheduledShift() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (messageId: string) => staffApi.stopScheduledShift(messageId),
    onSuccess: () =>
      qc.invalidateQueries({ queryKey: ["staff", "scheduled-shifts"] }),
  });
}
