import type { Types } from 'mongoose';

export interface AgentUserInstruction {
  id: string;
  userId: string;
  agentId: string;
  instruction: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface AgentUserInstructionInput {
  userId: Types.ObjectId | string;
  tenantId?: string;
  agentId: string;
  instruction: string;
}

export interface AgentUserInstructionScope {
  userId: Types.ObjectId | string;
  tenantId?: string;
  agentId: string;
}
