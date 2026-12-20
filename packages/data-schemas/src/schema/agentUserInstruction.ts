import mongoose, { Schema, Document, Types } from 'mongoose';

export interface IAgentUserInstruction extends Document {
  userId: Types.ObjectId;
  tenantId?: string;
  agentId: string;
  instruction: string;
  removedAgentId?: string;
  removedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const agentUserInstructionSchema: Schema<IAgentUserInstruction> = new Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    tenantId: { type: String, index: true },
    agentId: { type: String, required: true, trim: true, maxlength: 128 },
    removedAgentId: { type: String },
    removedAt: { type: Date },
    instruction: { type: String, required: true, trim: true, maxlength: 4000 },
  },
  { timestamps: true, collection: 'agent_user_instructions' },
);

agentUserInstructionSchema.index({ tenantId: 1, userId: 1, agentId: 1, createdAt: -1 });

// Removal metadata is useful for reopening affected chats for 90 days.
agentUserInstructionSchema.index({ removedAt: 1 }, { expireAfterSeconds: 90 * 86400 });
agentUserInstructionSchema.index({ tenantId: 1, userId: 1, removedAgentId: 1, removedAt: 1 });

export default agentUserInstructionSchema;
