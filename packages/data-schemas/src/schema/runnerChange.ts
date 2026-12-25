import { Schema } from 'mongoose';
import type { IRunnerChangeDocument } from '~/types/runner';

const runnerChangeSchema: Schema<IRunnerChangeDocument> = new Schema(
  {
    id: { type: String, required: true },
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    tenantId: { type: String, index: true },
    runnerId: { type: String, required: true },
    runId: { type: String, required: true },
    proposalIndex: { type: Number, required: true, min: 0 },
    skillId: { type: String, required: true },
    skillName: { type: String, required: true },
    op: { type: String, enum: ['append', 'patch'], required: true },
    beforeBody: { type: String, required: true },
    afterBody: { type: String, required: true },
    reason: { type: String, required: true, maxlength: 1000 },
    edited: { type: Boolean },
    appliedAt: { type: Date, required: true },
    undoneAt: { type: Date },
  },
  { timestamps: true },
);

runnerChangeSchema.index({ id: 1, tenantId: 1 }, { unique: true });
/** One change per proposal: applying the same proposal twice returns the first. */
runnerChangeSchema.index({ runId: 1, proposalIndex: 1 }, { unique: true });
runnerChangeSchema.index({ user: 1, appliedAt: -1 });
runnerChangeSchema.index({ runnerId: 1, appliedAt: -1 });

export default runnerChangeSchema;
