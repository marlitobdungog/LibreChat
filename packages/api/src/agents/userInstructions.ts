import type { Request, Response } from 'express';
type AgentUserInstruction = {
  id: string;
  userId: string;
  agentId: string;
  instruction: string;
  createdAt: Date;
  updatedAt: Date;
};

type AgentUserInstructionScope = { userId: string; tenantId?: string; agentId: string };
type AgentUserInstructionMethods = {
  listAgentUserInstructions: (scope: AgentUserInstructionScope) => Promise<AgentUserInstruction[]>;
  createAgentUserInstruction: (
    input: AgentUserInstructionScope & { instruction: string },
  ) => Promise<AgentUserInstruction>;
  markAgentUserInstructionRemoved: (
    scope: AgentUserInstructionScope,
    id: string,
  ) => Promise<boolean>;
};

export const MAX_AGENT_USER_INSTRUCTION_LENGTH = 4000;

type AuthenticatedRequest = Request & {
  user?: { id?: string; tenantId?: string | null };
};

type Dependencies = Pick<
  AgentUserInstructionMethods,
  'listAgentUserInstructions' | 'createAgentUserInstruction' | 'markAgentUserInstructionRemoved'
>;

export function createAgentUserInstructionHandlers(deps: Dependencies) {
  const getScope = (req: AuthenticatedRequest): AgentUserInstructionScope | null => {
    const userId = req.user?.id;
    const agentId = req.params.id;
    if (!userId || !agentId) return null;
    return {
      userId,
      agentId,
      ...(req.user?.tenantId ? { tenantId: req.user.tenantId } : {}),
    };
  };

  return {
    list: async (req: AuthenticatedRequest, res: Response): Promise<void> => {
      const scope = getScope(req);
      if (!scope) {
        res.sendStatus(401);
        return;
      }
      res.json({ instructions: await deps.listAgentUserInstructions(scope) });
    },
    create: async (req: AuthenticatedRequest, res: Response): Promise<void> => {
      const scope = getScope(req);
      if (!scope) {
        res.sendStatus(401);
        return;
      }
      if (typeof req.body?.instruction !== 'string') {
        res.status(400).json({ error: 'invalid_instruction' });
        return;
      }
      const instruction = req.body.instruction.trim();
      if (!instruction || instruction.length > MAX_AGENT_USER_INSTRUCTION_LENGTH) {
        res.status(400).json({ error: 'invalid_instruction' });
        return;
      }
      const saved = await deps.createAgentUserInstruction({ ...scope, instruction });
      res.status(201).json({ instruction: saved });
    },
    delete: async (req: AuthenticatedRequest, res: Response): Promise<void> => {
      const scope = getScope(req);
      if (!scope) {
        res.sendStatus(401);
        return;
      }
      const deleted = await deps.markAgentUserInstructionRemoved(scope, req.params.instructionId);
      if (!deleted) {
        res.sendStatus(404);
        return;
      }
      res.json({ removed: true });
    },
  };
}
