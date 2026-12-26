import type { Request, Response } from 'express';
import { createRunnerHandlers } from './handlers';

const body = {
  name: 'Skill reflection',
  templateId: 'skill-reflection',
  templateVersion: '1.2',
  trigger: { type: 'event', event: 'conversation.idle' },
  prompt: 'Review {{conversation}}',
  model: 'claude-haiku-5-5',
  output: { kind: 'proposals', schema: 'skill-changes-v1', approval: 'card' },
  limits: { maxCostUsd: 0.05, timeoutMs: 120000, maxChangesPerRun: 3 },
};

const on = { enabled: true, userCanCreate: true, allowedTriggers: ['idle', 'schedule', 'manual'] };

function res() {
  const out = { status: jest.fn(), json: jest.fn() };
  out.status.mockReturnValue(out);
  out.json.mockReturnValue(out);
  return out as unknown as Response & typeof out;
}
const req = (over: Record<string, unknown> = {}) =>
  ({ user: { id: 'u1' }, params: {}, query: {}, body, ...over }) as unknown as Request;

function deps() {
  const { model, ...rest } = body;
  const stored = {
    id: 'r1',
    _id: 'x',
    user: 'u1',
    tenantId: 't',
    ...rest,
    modelId: model,
    enabled: true,
  };
  return {
    createRunner: jest.fn().mockResolvedValue(stored),
    getRunnerForOwner: jest.fn().mockResolvedValue(stored),
    listRunnersForOwner: jest.fn().mockResolvedValue([stored]),
    updateRunnerForOwner: jest.fn().mockResolvedValue({ ...stored, enabled: false }),
    listRunnerRunsForOwner: jest.fn().mockResolvedValue([]),
  };
}

describe('runner handlers', () => {
  it('creates for the authenticated owner and hides owner fields', async () => {
    const d = deps();
    const r = res();
    await createRunnerHandlers({ ...d, getPolicy: () => on } as never).createRunner(req(), r);
    expect(d.createRunner).toHaveBeenCalledWith(
      'u1',
      expect.objectContaining({ tools: [], variables: {} }),
    );
    expect(r.status).toHaveBeenCalledWith(201);
    const sent = r.json.mock.calls[0][0];
    expect(sent).not.toHaveProperty('user');
    expect(sent).not.toHaveProperty('_id');
    expect(sent).not.toHaveProperty('tenantId');
  });

  it('ignores a client-supplied owner and rejects unknown fields', async () => {
    const d = deps();
    const r = res();
    await createRunnerHandlers({ ...d, getPolicy: () => on } as never).createRunner(
      req({ body: { ...body, user: 'u2' } }),
      r,
    );
    expect(r.status).toHaveBeenCalledWith(400);
    expect(d.createRunner).not.toHaveBeenCalled();
  });

  it('requires cron for schedule triggers and event for event triggers', async () => {
    const d = deps();
    for (const trigger of [
      { type: 'schedule' },
      { type: 'event' },
      { type: 'manual', cron: '* * * * *' },
    ]) {
      const r = res();
      await createRunnerHandlers({ ...d, getPolicy: () => on } as never).createRunner(
        req({ body: { ...body, trigger } }),
        r,
      );
      expect(r.status).toHaveBeenCalledWith(400);
    }
  });

  it('returns 404 for a runner the owner does not hold', async () => {
    const d = deps();
    d.getRunnerForOwner.mockResolvedValue(null);
    const r = res();
    await createRunnerHandlers({ ...d, getPolicy: () => on } as never).getRunner(
      req({ params: { id: 'other' } }),
      r,
    );
    expect(d.getRunnerForOwner).toHaveBeenCalledWith('u1', 'other');
    expect(r.status).toHaveBeenCalledWith(404);
  });

  it('disables through the owner-scoped update', async () => {
    const d = deps();
    const r = res();
    await createRunnerHandlers({ ...d, getPolicy: () => on } as never).disableRunner(
      req({ params: { id: 'r1' } }),
      r,
    );
    expect(d.updateRunnerForOwner).toHaveBeenCalledWith('u1', 'r1', { enabled: false });
  });

  it('refuses create when users cannot create or the trigger is not allowed', async () => {
    const d = deps();
    const a = res();
    await createRunnerHandlers({
      ...d,
      getPolicy: () => ({ enabled: true, userCanCreate: false }),
    } as never).createRunner(req(), a);
    expect(a.status).toHaveBeenCalledWith(403);
    const b = res();
    await createRunnerHandlers({
      ...d,
      getPolicy: () => ({ ...on, allowedTriggers: ['manual'] }),
    } as never).createRunner(req(), b);
    expect(b.status).toHaveBeenCalledWith(403);
    expect(d.createRunner).not.toHaveBeenCalled();
  });

  it('is off with no policy at all', async () => {
    const r = res();
    await createRunnerHandlers(deps() as never).listRunners(req(), r);
    expect(r.status).toHaveBeenCalledWith(404);
  });

  it('lists no pending proposals, not a 404, while Runners are off', async () => {
    const off = res();
    await createRunnerHandlers({
      ...deps(),
      getPolicy: () => ({ enabled: false }),
    } as never).listPendingProposals(req(), off);
    expect(off.json).toHaveBeenCalledWith({ proposals: [] });
    expect(off.status).not.toHaveBeenCalled();
  });

  it('is 404 when the admin switch is off and 401 without a user', async () => {
    const d = deps();
    const off = res();
    await createRunnerHandlers({
      ...d,
      getPolicy: () => ({ enabled: false }),
    } as never).listRunners(req(), off);
    expect(off.status).toHaveBeenCalledWith(404);
    const anon = res();
    await createRunnerHandlers({ ...d, getPolicy: () => on } as never).listRunners(
      req({ user: undefined }),
      anon,
    );
    expect(anon.status).toHaveBeenCalledWith(401);
  });
});
