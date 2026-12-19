import type { Types } from 'mongoose';
import type {
  AgentUserInstruction,
  AgentUserInstructionInput,
  AgentUserInstructionScope,
} from '~/types/agentUserInstruction';

export interface AgentUserInstructionMethods {
  listAgentUserInstructions: (scope: AgentUserInstructionScope) => Promise<AgentUserInstruction[]>;
  createAgentUserInstruction: (input: AgentUserInstructionInput) => Promise<AgentUserInstruction>;
  markAgentUserInstructionRemoved: (
    scope: AgentUserInstructionScope,
    id: string,
  ) => Promise<boolean>;
  listAgentUserInstructionRemovals: (
    scope: AgentUserInstructionScope,
    since: Date,
  ) => Promise<string[]>;
  deleteAgentUserInstruction: (
    scope: AgentUserInstructionScope,
    id: string,
  ) => Promise<AgentUserInstruction | null>;
}

function scopeFilter(scope: AgentUserInstructionScope) {
  return {
    userId: scope.userId,
    agentId: scope.agentId,
    tenantId: scope.tenantId ?? null,
  };
}

function toRecord(row: {
  _id: Types.ObjectId;
  userId: Types.ObjectId;
  agentId: string;
  instruction: string;
  createdAt: Date;
  updatedAt: Date;
}): AgentUserInstruction {
  return {
    id: String(row._id),
    userId: String(row.userId),
    agentId: row.agentId,
    instruction: row.instruction,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export function createAgentUserInstructionMethods(mongoose: typeof import('mongoose')) {
  const Model = () => mongoose.models.AgentUserInstruction;
  return {
    async listAgentUserInstructions(
      scope: AgentUserInstructionScope,
    ): Promise<AgentUserInstruction[]> {
      const rows = await Model().find(scopeFilter(scope)).sort({ createdAt: 1, _id: 1 }).lean();
      return rows.map(toRecord);
    },
    async createAgentUserInstruction(
      input: AgentUserInstructionInput,
    ): Promise<AgentUserInstruction> {
      const [row] = await Model().create([
        { ...scopeFilter(input), instruction: input.instruction },
      ]);
      return toRecord(row);
    },
    async markAgentUserInstructionRemoved(
      scope: AgentUserInstructionScope,
      id: string,
    ): Promise<boolean> {
      if (!mongoose.isValidObjectId(id) || !scope.agentId) return false;
      const filter = scopeFilter(scope);
      const result = await Model().updateOne(
        { ...filter, _id: id },
        {
          $set: { removedAgentId: scope.agentId },
          $currentDate: { removedAt: true },
          $unset: { agentId: '', instruction: '' },
        },
      );
      if (result.modifiedCount === 1) return true;
      const { agentId, ...owner } = filter;
      return Boolean(await Model().exists({ ...owner, _id: id, removedAgentId: agentId }));
    },
    async listAgentUserInstructionRemovals(
      scope: AgentUserInstructionScope,
      since: Date,
    ): Promise<string[]> {
      const { agentId, ...owner } = scopeFilter(scope);
      const rows = await Model()
        .find({
          ...owner,
          removedAgentId: agentId,
          removedAt: { $gt: new Date(Math.max(since.getTime(), Date.now() - 90 * 86400000)) },
        })
        .select('_id')
        .lean();
      return rows.map(({ _id }) => String(_id));
    },
    async deleteAgentUserInstruction(
      scope: AgentUserInstructionScope,
      id: string,
    ): Promise<AgentUserInstruction | null> {
      if (!mongoose.isValidObjectId(id)) return null;
      const row = await Model()
        .findOneAndDelete({ ...scopeFilter(scope), _id: id })
        .lean();
      return row ? toRecord(row) : null;
    },
  };
}
