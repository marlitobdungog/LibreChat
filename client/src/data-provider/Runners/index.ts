/* Runners: background jobs that propose changes */
import { isAxiosError } from 'axios';
import { QueryKeys, dataService } from 'librechat-data-provider';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import type { TRunnerProposal } from 'librechat-data-provider';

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
