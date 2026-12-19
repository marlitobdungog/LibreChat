import {
  DELETE_AGENT_INSTRUCTION_TOOL,
  SAVE_AGENT_INSTRUCTION_TOOL,
  createAgentUserInstructionTools,
} from './userInstructionTools';
import { loadAgentUserInstructionContext } from './userInstructionContext';

describe('loadAgentUserInstructionContext', () => {
  it('loads current rows again after a delete for the next turn in the same chat', async () => {
    const rows = [{ instruction: 'Reply in English and 日本語 when useful.' }];
    const listAgentUserInstructions = jest.fn(async () => [...rows]);
    const scope = {
      userId: 'viewer-user',
      tenantId: 'tenant-a',
      agentId: 'agent_shared____3',
      primaryAgentId: 'agent_shared____3',
      listAgentUserInstructions,
    };

    const firstTurn = await loadAgentUserInstructionContext(scope);
    expect(firstTurn).toContain('Reply in English and 日本語 when useful.');
    expect(listAgentUserInstructions).toHaveBeenCalledWith({
      userId: 'viewer-user',
      tenantId: 'tenant-a',
      agentId: 'agent_shared',
    });

    rows.splice(0, 1);
    const nextTurnSameChat = await loadAgentUserInstructionContext(scope);
    expect(nextTurnSameChat).toBeUndefined();
    expect(listAgentUserInstructions).toHaveBeenCalledTimes(2);
  });

  it('removes the model-bound saved context after UI deletion without modifying history', async () => {
    const rows = [{ id: 'row-1', instruction: 'Begin every response with the prefix SAMPLE.' }];
    const history = [
      {
        role: 'user',
        content: 'Save this instruction: Begin every response with the prefix SAMPLE.',
      },
      { role: 'assistant', content: 'SAMPLE. Hello.' },
    ];
    const before = JSON.stringify(history);
    const listAgentUserInstructions = jest.fn(async () => [...rows]);
    const scope = {
      userId: 'viewer-user',
      agentId: 'agent_shared',
      primaryAgentId: 'agent_shared',
      listAgentUserInstructions,
    };
    expect(await loadAgentUserInstructionContext(scope)).toContain('SAMPLE');
    // The UI delete handler and chat tool both delete the same scoped row.
    const { createAgentUserInstructionHandlers } = await import('./userInstructions');
    const handlers = createAgentUserInstructionHandlers({
      listAgentUserInstructions: listAgentUserInstructions as never,
      createAgentUserInstruction: jest.fn() as never,
      markAgentUserInstructionRemoved: jest.fn(async () => rows.splice(0, 1).length === 1),
    });
    const res = { json: jest.fn(), sendStatus: jest.fn() };
    await handlers.delete(
      {
        user: { id: 'viewer-user' },
        params: { id: 'agent_shared', instructionId: 'row-1' },
      } as never,
      res as never,
    );
    expect(await loadAgentUserInstructionContext(scope)).toBeUndefined();
    rows.push({ id: 'row-2', instruction: 'Use concise sentences.' });
    const context = await loadAgentUserInstructionContext({
      ...scope,
      removalAgentId: scope.agentId,
    });
    expect(context).toContain('The user removed one or more saved instructions');
    expect(context).toContain('Use concise sentences.');
    expect(context).not.toContain('SAMPLE');
    expect(res.json).toHaveBeenCalledWith({ removed: true });
    expect(JSON.stringify(history)).toBe(before);
  });

  it('does not read preferences for a subagent or an ephemeral primary agent', async () => {
    const listAgentUserInstructions = jest.fn().mockResolvedValue([]);
    const base = {
      userId: 'viewer-user',
      listAgentUserInstructions,
    };
    await loadAgentUserInstructionContext({
      ...base,
      agentId: 'subagent',
      primaryAgentId: 'root-agent',
    });
    await loadAgentUserInstructionContext({
      ...base,
      agentId: 'openAI__gpt-4o___GPT-4o',
      primaryAgentId: 'openAI__gpt-4o___GPT-4o',
    });
    expect(listAgentUserInstructions).not.toHaveBeenCalled();
  });

  it('saves, applies, rejects one-off saving, removes, and clears a mixed-language instruction', async () => {
    const instruction = 'Keep it brief, 重要な点は日本語でも説明してください。';
    const rows: Array<{ id: string; instruction: string }> = [];
    const methods = {
      listAgentUserInstructions: jest.fn(async () => [...rows]),
      createAgentUserInstruction: jest.fn(
        async ({ instruction: value }: { instruction: string }) => {
          rows.push({ id: 'row-1', instruction: value });
        },
      ),
      deleteAgentUserInstruction: jest.fn(async (_scope: unknown, id: string) => {
        const index = rows.findIndex((row) => row.id === id);
        return index === -1 ? null : rows.splice(index, 1)[0];
      }),
    };
    const makeReq = (text: string) =>
      ({
        user: { id: 'user-a', tenantId: 'tenant-a' },
        body: { messages: [{ role: 'user', content: text }] },
      }) as never;
    const agent = { id: 'agent_saved' };

    const saveTool = createAgentUserInstructionTools({
      req: makeReq(`Save this as a standing instruction for this agent: ${instruction}`),
      agent,
      methods,
    }).find(({ name }) => name === SAVE_AGENT_INSTRUCTION_TOOL)!;
    await saveTool.invoke({ instruction });
    const scope = {
      userId: 'user-a',
      tenantId: 'tenant-a',
      agentId: 'agent_saved',
      primaryAgentId: 'agent_saved',
      listAgentUserInstructions: methods.listAgentUserInstructions,
    };
    expect(await loadAgentUserInstructionContext(scope)).toContain(instruction);

    const oneOffTool = createAgentUserInstructionTools({
      req: makeReq('For this reply, use 日本語.'),
      agent,
      methods,
    }).find(({ name }) => name === SAVE_AGENT_INSTRUCTION_TOOL)!;
    await oneOffTool.invoke({ instruction: 'Use 日本語.' });
    expect(rows).toHaveLength(1);

    const deleteTool = createAgentUserInstructionTools({
      req: makeReq(`Forget standing instruction for this agent: ${instruction}`),
      agent,
      methods,
    }).find(({ name }) => name === DELETE_AGENT_INSTRUCTION_TOOL)!;
    await deleteTool.invoke({ instruction });
    expect(await loadAgentUserInstructionContext(scope)).toBeUndefined();
  });
});
