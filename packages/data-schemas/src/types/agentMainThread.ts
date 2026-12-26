import type { Types } from 'mongoose';

/** One user's main thread with one agent is found by this and nothing else. */
export interface AgentMainThreadScope {
  userId: Types.ObjectId | string;
  tenantId?: string;
  agentId: string;
}
