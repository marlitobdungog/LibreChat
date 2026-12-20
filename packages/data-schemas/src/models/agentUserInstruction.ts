import { Model } from 'mongoose';
import schema, { IAgentUserInstruction } from '~/schema/agentUserInstruction';
import { applyTenantIsolation } from '~/models/plugins/tenantIsolation';

export function createAgentUserInstructionModel(
  mongoose: typeof import('mongoose'),
): Model<IAgentUserInstruction> {
  applyTenantIsolation(schema);
  return (
    mongoose.models.AgentUserInstruction ||
    mongoose.model<IAgentUserInstruction>('AgentUserInstruction', schema)
  );
}
