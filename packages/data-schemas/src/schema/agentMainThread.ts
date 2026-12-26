import mongoose, { Schema } from 'mongoose';
import type { Types } from 'mongoose';

export interface IAgentMainThread {
  /** Built from the tenant, user and agent, so one main thread per pair needs no extra index. */
  _id: string;
  userId: Types.ObjectId;
  tenantId?: string;
  agentId: string;
  conversationId: string;
  createdAt: Date;
  updatedAt: Date;
}

/** Which conversation is a user's main thread with an agent. */
const agentMainThreadSchema: Schema<IAgentMainThread> = new Schema<IAgentMainThread>(
  {
    _id: { type: String, required: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    tenantId: { type: String, index: true },
    agentId: { type: String, required: true, maxlength: 128 },
    conversationId: { type: String, required: true, maxlength: 128 },
  },
  { timestamps: true, collection: 'agent_main_threads' },
);

export default agentMainThreadSchema;
