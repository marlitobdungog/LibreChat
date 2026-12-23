/** One proposal from a Runner, waiting for the owner to approve, edit or reject it. */
export type TRunnerProposal = {
  runId: string;
  index: number;
  runnerId: string;
  runnerName: string;
  startedAt: string;
  proposal: {
    skill: string;
    op: 'append' | 'patch' | 'create';
    reason: string;
    before?: string;
    after?: string;
    text?: string;
  };
};
