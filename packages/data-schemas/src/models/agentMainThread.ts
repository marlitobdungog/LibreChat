import type { Model } from 'mongoose';
import type { IAgentMainThread } from '~/schema/agentMainThread';
import { applyTenantIsolation } from '~/models/plugins/tenantIsolation';
import schema from '~/schema/agentMainThread';

export function createAgentMainThreadModel(
  mongoose: typeof import('mongoose'),
): Model<IAgentMainThread> {
  applyTenantIsolation(schema);
  return (
    mongoose.models.AgentMainThread || mongoose.model<IAgentMainThread>('AgentMainThread', schema)
  );
}
