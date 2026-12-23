/* Runners: background jobs that propose changes */
import { isAxiosError } from 'axios';
import { QueryKeys, dataService } from 'librechat-data-provider';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import type { TRunner, TRunnerProposal, TRunnerUpdate } from 'librechat-data-provider';

/** The proposals waiting for the owner in one chat. A server with Runners off answers 404: none. */
export const useRunnerProposals = (conversationId?: string | null, enabled = true) =>
  useQuery<TRunnerProposal[]>(
    [QueryKeys.runnerProposals, conversationId],
    async () => {
      try {
        return (await dataService.getRunnerProposals(conversationId!)).proposals;
      } catch (error) {
        if (isAxiosError(error) && error.response?.status === 404) return [];
        throw error;
      }
    },
    { enabled: enabled && Boolean(conversationId), retry: false, refetchOnWindowFocus: true },
  );

type Decision = {
  runId: string;
  index: number;
  decision: 'apply' | 'reject';
  edit?: { text?: string; after?: string };
};

export const useDecideRunnerProposal = (conversationId?: string | null) => {
  const queryClient = useQueryClient();
  return useMutation(
    ({ runId, index, decision, edit }: Decision) =>
      dataService.decideRunnerProposal(runId, index, decision, edit),
    {
      onSettled: () => queryClient.invalidateQueries([QueryKeys.runnerProposals, conversationId]),
    },
  );
};

export const useUndoRunnerChange = () =>
  useMutation((changeId: string) => dataService.undoRunnerChange(changeId));

const notFound = (error: unknown) => isAxiosError(error) && error.response?.status === 404;

/** The owner's Runners. `null` when the server has Runners off (404), so the tab can hide itself. */
export const useRunnersQuery = (enabled = true) =>
  useQuery<TRunner[] | null>(
    [QueryKeys.runners],
    async () => {
      try {
        return (await dataService.getRunners()).runners;
      } catch (error) {
        if (notFound(error)) return null;
        throw error;
      }
    },
    { enabled, retry: false, staleTime: 60_000 },
  );

export const useRunnerTemplatesQuery = (enabled = true) =>
  useQuery(
    [QueryKeys.runnerTemplates],
    async () => (await dataService.getRunnerTemplates()).templates,
    {
      enabled,
      retry: false,
    },
  );

export const useRunnerChangesQuery = (runnerId?: string) =>
  useQuery(
    [QueryKeys.runnerChanges, runnerId],
    async () => (await dataService.getRunnerChanges(runnerId!)).changes,
    { enabled: Boolean(runnerId), retry: false },
  );

export const useCreateRunnerFromTemplate = () => {
  const queryClient = useQueryClient();
  return useMutation(
    (body: { templateId: string; name?: string; agent_id?: string }) =>
      dataService.createRunnerFromTemplate(body),
    { onSuccess: () => queryClient.invalidateQueries([QueryKeys.runners]) },
  );
};

export const useUpdateRunner = () => {
  const queryClient = useQueryClient();
  return useMutation(
    ({ id, patch }: { id: string; patch: TRunnerUpdate }) => dataService.updateRunner(id, patch),
    { onSuccess: () => queryClient.invalidateQueries([QueryKeys.runners]) },
  );
};

export const useUpdateRunnerTemplate = () => {
  const queryClient = useQueryClient();
  return useMutation((id: string) => dataService.updateRunnerTemplate(id), {
    onSuccess: () => queryClient.invalidateQueries([QueryKeys.runners]),
  });
};

export const useUndoRunnerChangeAndRefresh = (runnerId?: string) => {
  const queryClient = useQueryClient();
  return useMutation((changeId: string) => dataService.undoRunnerChange(changeId), {
    onSettled: () => queryClient.invalidateQueries([QueryKeys.runnerChanges, runnerId]),
  });
};
