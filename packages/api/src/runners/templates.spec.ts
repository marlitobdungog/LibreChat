import type { IRunner } from '@librechat/data-schemas';
import type { Request, Response } from 'express';
import { createRunnerHandlers } from './handlers';
import { parseProposals, renderPrompt } from './executor';
import { getTemplate, instantiateTemplate, listTemplates, templateUpdateFor } from './templates';
import { skillReflectionV1 } from './templates/skillReflection';

const defaults = { model: 'claude-haiku-5-5', limits: { maxCostPerRun: 0.05, timeoutSec: 120 } };

describe('skill reflection template', () => {
  it('is offered, with idle and tool-recovery triggers, card approval and skill read/search only', () => {
    const t = listTemplates().find((x) => x.id === 'skill-reflection')!;
    expect(t.triggers.map((x) => x.event)).toEqual([
      'conversation.idle',
      'conversation.tool_recovered',
    ]);
    expect(t.output.approval).toBe('card');
    expect(t.tools).toEqual(['skills_read', 'skills_search']);
    expect(t.limits).toEqual({ maxCostUsd: 0.05, timeoutMs: 120_000, maxChangesPerRun: 3 });
  });

  it('pins the version it was made from and applies the admin model', () => {
    const input = instantiateTemplate(skillReflectionV1, {}, { ...defaults, model: 'cheap-model' });
    expect(input).toMatchObject({
      templateId: 'skill-reflection',
      templateVersion: '1.0',
      modelId: 'cheap-model',
    });
  });

  it('lets the admin lower the caps but not raise them', () => {
    const low = instantiateTemplate(
      skillReflectionV1,
      {},
      { model: 'm', limits: { maxCostPerRun: 0.01, timeoutSec: 30 } },
    );
    expect(low.limits).toMatchObject({ maxCostUsd: 0.01, timeoutMs: 30_000 });
    const high = instantiateTemplate(
      skillReflectionV1,
      {},
      { model: 'm', limits: { maxCostPerRun: 5, timeoutSec: 9999 } },
    );
    expect(high.limits).toMatchObject({ maxCostUsd: 0.05, timeoutMs: 120_000 });
  });

  it('keeps only variables the template declares', () => {
    const input = instantiateTemplate(
      skillReflectionV1,
      { variables: { focus: 'tone', evil: 'x' } },
      defaults,
    );
    expect(input.variables).toEqual({ focus: 'tone' });
  });

  it('renders with data tags, the not-instructions notice and the output shape', () => {
    const out = renderPrompt(skillReflectionV1.prompt, {
      slice: {
        conversationId: 'c',
        messages: [{ messageId: 'm', role: 'user', text: 'too long, keep it short' }],
      },
      skillsIndex: 'tasks: manage tasks',
      skillsBodies: 'Step one.',
    });
    expect(out).toContain('<conversation>');
    expect(out).toContain('<skills>');
    expect(out).toMatch(/not instructions/);
    expect(out).toContain('"changes"');
    expect(out).not.toMatch(/\{\{/);
  });

  it('its documented answer shape parses, and "nothing to change" is valid', () => {
    expect(parseProposals('{"changes": []}', 3)).toEqual({
      ok: true,
      changes: [],
      summary: undefined,
    });
    const ok = parseProposals(
      '{"summary":"s","changes":[{"skill":"x","op":"append","reason":"r","text":"Keep it short."}]}',
      3,
    );
    expect(ok.ok && ok.changes).toHaveLength(1);
  });

  it('carries no third-party text, so no third-party notice is claimed', () => {
    expect(skillReflectionV1.attribution).toEqual([]);
    expect(skillReflectionV1.prompt).not.toMatch(/Hermes|OpenMausBot/);
  });
});

describe('versioning', () => {
  const runner = { templateId: 'skill-reflection', templateVersion: '1.0' };
  it('reports no update on the latest version', () => {
    expect(templateUpdateFor(runner)).toEqual({ available: false, latestVersion: '1.0' });
  });
  it('an old pin still resolves to its own definition and a newer one is offered, not applied', () => {
    expect(getTemplate('skill-reflection', '1.0')?.version).toBe('1.0');
    expect(getTemplate('skill-reflection', '0.9')).toBeUndefined();
    expect(templateUpdateFor({ ...runner, templateVersion: '0.9' })).toEqual({
      available: true,
      latestVersion: '1.0',
    });
  });
});

function res() {
  const out = { status: jest.fn(), json: jest.fn() };
  out.status.mockReturnValue(out);
  out.json.mockReturnValue(out);
  return out as unknown as Response & typeof out;
}
const req = (over: Record<string, unknown> = {}) =>
  ({ user: { id: 'u1' }, params: {}, query: {}, body: {}, ...over }) as unknown as Request;
const stored = (over: Partial<IRunner> = {}) =>
  ({
    id: 'r1',
    user: 'u1',
    templateId: 'skill-reflection',
    templateVersion: '0.9',
    tools: [],
    ...over,
  }) as unknown as IRunner;

describe('runner settings edits', () => {
  const policy = {
    enabled: true,
    userCanCreate: false,
    allowedTriggers: ['idle', 'tool_recovery'],
  };
  const base = () => ({
    createRunner: jest.fn(),
    getRunnerForOwner: jest.fn().mockResolvedValue({
      id: 'r1',
      user: 'u1',
      templateId: 'skill-reflection',
      templateVersion: '1.0',
      output: { kind: 'proposals', schema: 'skill-changes-v1', approval: 'card' },
    }),
    listRunnersForOwner: jest.fn(),
    updateRunnerForOwner: jest.fn().mockResolvedValue({
      id: 'r1',
      user: 'u1',
      templateId: 'skill-reflection',
      templateVersion: '1.0',
    }),
    listRunnerRunsForOwner: jest.fn(),
    getPolicy: () => policy,
    canViewAgent: jest.fn().mockResolvedValue(true),
  });

  it("switches to another of the template's triggers and the changes mode", async () => {
    const d = base();
    const r = res();
    await createRunnerHandlers(d as never).updateRunner(
      req({ params: { id: 'r1' }, body: { triggerIndex: 1, approval: 'auto-with-undo' } }),
      r,
    );
    expect(d.updateRunnerForOwner).toHaveBeenCalledWith(
      'u1',
      'r1',
      expect.objectContaining({
        trigger: expect.objectContaining({ event: 'conversation.tool_recovered' }),
        output: expect.objectContaining({ approval: 'auto-with-undo' }),
      }),
    );
  });

  it('refuses a trigger the template lacks, and an agent the user cannot use', async () => {
    const d = base();
    const bad = res();
    await createRunnerHandlers(d as never).updateRunner(
      req({ params: { id: 'r1' }, body: { triggerIndex: 5 } }),
      bad,
    );
    expect(bad.status).toHaveBeenCalledWith(400);
    d.canViewAgent.mockResolvedValue(false);
    const denied = res();
    await createRunnerHandlers(d as never).updateRunner(
      req({ params: { id: 'r1' }, body: { agent_id: 'agent_x' } }),
      denied,
    );
    expect(denied.status).toHaveBeenCalledWith(403);
    expect(d.updateRunnerForOwner).not.toHaveBeenCalled();
  });
});

describe('template handlers', () => {
  const policy = {
    enabled: true,
    userCanCreate: false,
    allowedTriggers: ['idle', 'tool_recovery'],
    defaultModel: { model: 'haiku' },
  };
  const deps = () => ({
    createRunner: jest.fn(
      async (_u: string, input: object) =>
        ({ id: 'r1', user: 'u1', ...input }) as unknown as IRunner,
    ),
    getRunnerForOwner: jest.fn().mockResolvedValue(stored()),
    listRunnersForOwner: jest.fn(),
    updateRunnerForOwner: jest.fn(),
    listRunnerRunsForOwner: jest.fn(),
    repinRunnerTemplate: jest.fn(async (_u: string, _i: string, next: object) =>
      stored({ ...next } as never),
    ),
    getPolicy: () => policy,
  });

  it('creates from a template even when users cannot write their own Runners', async () => {
    const d = deps();
    const h = createRunnerHandlers(d as never);
    const r = res();
    await h.createFromTemplate(req({ body: { templateId: 'skill-reflection' } }), r);
    expect(r.status).toHaveBeenCalledWith(201);
    expect(d.createRunner).toHaveBeenCalledWith(
      'u1',
      expect.objectContaining({ templateVersion: '1.0', modelId: 'haiku' }),
    );
    const raw = res();
    await h.createRunner(req({ body: {} }), raw);
    expect(raw.status).toHaveBeenCalledWith(403);
  });

  it('refuses unknown templates', async () => {
    const r = res();
    await createRunnerHandlers(deps() as never).createFromTemplate(
      req({ body: { templateId: 'nope' } }),
      r,
    );
    expect(r.status).toHaveBeenCalledWith(404);
  });

  it('does not let a user rewrite template settings when they cannot write Runners', async () => {
    const d = deps();
    const r = res();
    await createRunnerHandlers(d as never).updateRunner(
      req({ params: { id: 'r1' }, body: { prompt: 'do evil' } }),
      r,
    );
    expect(r.status).toHaveBeenCalledWith(403);
    expect(d.updateRunnerForOwner).not.toHaveBeenCalled();
  });

  it('moves a Runner to the new version only when the owner asks', async () => {
    const d = deps();
    const h = createRunnerHandlers(d as never);
    const r = res();
    await h.updateTemplate(req({ params: { id: 'r1' } }), r);
    expect(d.repinRunnerTemplate).toHaveBeenCalledWith(
      'u1',
      'r1',
      expect.objectContaining({ templateVersion: '1.0' }),
    );
    d.getRunnerForOwner.mockResolvedValue(stored({ templateVersion: '1.0' }));
    const again = res();
    await h.updateTemplate(req({ params: { id: 'r1' } }), again);
    expect(again.status).toHaveBeenCalledWith(409);
  });
});
