import type { IRunnerChange, IRunnerRun } from '@librechat/data-schemas';
import { createChangeEngine, isNoteOnly } from './changes';

type Skill = {
  id: string;
  name: string;
  body: string;
  version: number;
  source?: string;
  frontmatter?: Record<string, unknown>;
};

function engine(opts: {
  proposals: object[];
  skill?: Partial<Skill> | null;
  run?: Partial<IRunnerRun>;
}) {
  const state = {
    skill:
      opts.skill === null
        ? null
        : ({
            id: 's1',
            name: 'tasks',
            body: 'Step one.\nStep two.\n',
            version: 1,
            source: 'inline',
            ...opts.skill,
          } as Skill),
    changes: [] as IRunnerChange[],
    decisions: [] as { index: number; state: string }[],
  };
  const deps = {
    getRunnerRunForOwner: jest.fn(async (_u: string, runId: string) =>
      runId === 'run1'
        ? ({
            id: 'run1',
            runnerId: 'r1',
            user: 'u1',
            proposals: opts.proposals,
            decisions: state.decisions,
            ...opts.run,
          } as unknown as IRunnerRun)
        : null,
    ),
    getOwnSkillByName: jest.fn(async () => (state.skill ? { ...state.skill } : null)),
    updateSkillBody: jest.fn(async (_id: string, version: number, body: string) => {
      if (!state.skill) return 'not_found' as const;
      if (state.skill.version !== version) return 'conflict' as const;
      state.skill = { ...state.skill, body, version: version + 1 };
      return 'updated' as const;
    }),
    insertRunnerChange: jest.fn(async (input: Omit<IRunnerChange, 'id'>) => {
      const existing = state.changes.find(
        (c) => c.runId === input.runId && c.proposalIndex === input.proposalIndex,
      );
      if (existing) return { change: existing, created: false };
      const change = { ...input, id: `chg${state.changes.length + 1}` } as IRunnerChange;
      state.changes.push(change);
      return { change, created: true };
    }),
    discardRunnerChange: jest.fn(async (id: string) => {
      state.changes = state.changes.filter((c) => c.id !== id);
    }),
    getRunnerChangeForOwner: jest.fn(
      async (_u: string, id: string) => state.changes.find((c) => c.id === id) ?? null,
    ),
    markRunnerChangeUndone: jest.fn(async (_u: string, id: string, at: Date) => {
      const c = state.changes.find((x) => x.id === id);
      if (!c || c.undoneAt) return null;
      c.undoneAt = at;
      return c;
    }),
    decideRunnerProposal: jest.fn(
      async (_u: string, _r: string, d: { index: number; state: string }) => {
        state.decisions.push(d);
        return {} as IRunnerRun;
      },
    ),
  };
  return { svc: createChangeEngine(deps), deps, state };
}

const append = {
  skill: 'tasks',
  op: 'append',
  reason: 'corrected twice',
  text: 'Check for a duplicate first.',
};
const patch = {
  skill: 'tasks',
  op: 'patch',
  reason: 'order',
  before: 'Step one.',
  after: 'Step zero.\nStep one.',
};

describe('apply', () => {
  it('appends a note and journals exact before/after text', async () => {
    const { svc, state } = engine({ proposals: [append] });
    const result = await svc.applyProposal('u1', 'run1', 0);
    expect(result.status).toBe('applied');
    expect(state.skill?.body).toBe('Step one.\nStep two.\n\nCheck for a duplicate first.\n');
    expect(state.changes[0]).toMatchObject({ beforeBody: 'Step one.\nStep two.\n', op: 'append' });
    expect(state.decisions).toEqual([expect.objectContaining({ index: 0, state: 'applied' })]);
  });

  it('patches only when the anchor is present exactly once', async () => {
    expect((await engine({ proposals: [patch] }).svc.applyProposal('u1', 'run1', 0)).status).toBe(
      'applied',
    );
    expect(
      (
        await engine({ proposals: [patch], skill: { body: 'Other text.' } }).svc.applyProposal(
          'u1',
          'run1',
          0,
        )
      ).status,
    ).toBe('stale');
    expect(
      (
        await engine({
          proposals: [patch],
          skill: { body: 'Step one. Step one.' },
        }).svc.applyProposal('u1', 'run1', 0)
      ).status,
    ).toBe('stale');
  });

  it('does not duplicate a lesson the skill already holds', async () => {
    const { svc, deps } = engine({
      proposals: [append],
      skill: { body: 'x\nCheck for a duplicate first.\n' },
    });
    expect((await svc.applyProposal('u1', 'run1', 0)).status).toBe('duplicate');
    expect(deps.updateSkillBody).not.toHaveBeenCalled();
  });

  it('is idempotent: applying the same proposal twice changes the skill once', async () => {
    const { svc, state } = engine({ proposals: [append] });
    await svc.applyProposal('u1', 'run1', 0);
    const again = await svc.applyProposal('u1', 'run1', 0);
    expect(again.status).toBe('already_decided');
    expect(state.changes).toHaveLength(1);
  });

  it('only appends to a note-only skill', async () => {
    const note = { frontmatter: { 'note-only': true } };
    expect(
      (await engine({ proposals: [patch], skill: note }).svc.applyProposal('u1', 'run1', 0)).status,
    ).toBe('note_only');
    expect(
      (await engine({ proposals: [append], skill: note }).svc.applyProposal('u1', 'run1', 0))
        .status,
    ).toBe('applied');
    expect(isNoteOnly({ noteOnly: true })).toBe(true);
  });

  it('refuses synced skills, missing skills and create', async () => {
    expect(
      (
        await engine({ proposals: [append], skill: { source: 'github' } }).svc.applyProposal(
          'u1',
          'run1',
          0,
        )
      ).status,
    ).toBe('skill_read_only');
    expect(
      (await engine({ proposals: [append], skill: null }).svc.applyProposal('u1', 'run1', 0))
        .status,
    ).toBe('skill_missing');
    expect(
      (
        await engine({
          proposals: [{ skill: 'n', op: 'create', reason: 'r', text: 'b', description: 'd' }],
        }).svc.applyProposal('u1', 'run1', 0)
      ).status,
    ).toBe('unsupported');
  });

  it("applies the user's edited text, and refuses an edit carrying a credential", async () => {
    const a = engine({ proposals: [append] });
    await a.svc.applyProposal('u1', 'run1', 0, { text: 'Keep it short.' });
    expect(a.state.skill?.body).toContain('Keep it short.');
    expect(a.state.changes[0].edited).toBe(true);
    const b = engine({ proposals: [append] });
    expect(
      (await b.svc.applyProposal('u1', 'run1', 0, { text: 'key sk-abcdefghijklmnop1234' })).status,
    ).toBe('invalid');
  });

  it('rolls the journal entry back when the skill moved under it', async () => {
    const { svc, state, deps } = engine({ proposals: [append] });
    deps.updateSkillBody.mockResolvedValueOnce('conflict');
    expect((await svc.applyProposal('u1', 'run1', 0)).status).toBe('conflict');
    expect(state.changes).toHaveLength(0);
    expect(state.decisions).toHaveLength(0);
  });

  it("does not reach another user's run", async () => {
    expect((await engine({ proposals: [append] }).svc.applyProposal('u1', 'other', 0)).status).toBe(
      'not_found',
    );
  });

  it('reject records the decision and applies nothing', async () => {
    const { svc, deps } = engine({ proposals: [append] });
    expect((await svc.rejectProposal('u1', 'run1', 0)).status).toBe('rejected');
    expect(deps.updateSkillBody).not.toHaveBeenCalled();
  });
});

describe('undo', () => {
  it('restores the exact earlier text', async () => {
    const { svc, state } = engine({ proposals: [append] });
    const before = state.skill!.body;
    await svc.applyProposal('u1', 'run1', 0);
    expect((await svc.undoChange('u1', 'chg1')).status).toBe('undone');
    expect(state.skill?.body).toBe(before);
    expect((await svc.undoChange('u1', 'chg1')).status).toBe('already_undone');
  });

  it('will not overwrite later edits unless forced', async () => {
    const { svc, state } = engine({ proposals: [append] });
    await svc.applyProposal('u1', 'run1', 0);
    state.skill = { ...state.skill!, body: `${state.skill!.body}user edit\n` };
    expect((await svc.undoChange('u1', 'chg1')).status).toBe('modified_since');
    expect((await svc.undoChange('u1', 'chg1', true)).status).toBe('undone');
  });
});
