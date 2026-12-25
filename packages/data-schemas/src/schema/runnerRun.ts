import { Schema } from 'mongoose';
import { RUNNER_RUN_STATUSES, RUNNER_TRIGGER_TYPES } from '~/types/runner';
import type { IRunnerRunDocument } from '~/types/runner';

const runnerRunSchema: Schema<IRunnerRunDocument> = new Schema(
  {
    id: { type: String, required: true },
    runnerId: { type: String, required: true },
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    tenantId: { type: String, index: true },
    /** The template version and config revision the run executed under. */
    templateVersion: { type: String },
    configRevision: { type: Number, min: 0 },
    conversationId: { type: String },
    dedupeKey: { type: String, maxlength: 512 },
    attempts: { type: Number, default: 0, min: 0 },
    notBefore: { type: Date },
    trigger: {
      type: new Schema(
        {
          type: { type: String, enum: RUNNER_TRIGGER_TYPES, required: true },
          event: { type: String, maxlength: 128 },
          focus: { type: String, maxlength: 500 },
        },
        { _id: false },
      ),
      required: true,
    },
    startedAt: { type: Date, required: true },
    endedAt: { type: Date },
    status: { type: String, enum: RUNNER_RUN_STATUSES, required: true },
    error: { type: String, maxlength: 2048 },
    costUsd: { type: Number, default: 0, min: 0 },
    checkpoint: {
      type: new Schema(
        { conversationId: { type: String, required: true }, lastMessageId: { type: String } },
        { _id: false },
      ),
      default: undefined,
    },
    proposals: { type: [Schema.Types.Mixed] as never, default: [] },
    appliedChangeIds: { type: [String], default: [] },
    decisions: {
      type: [
        new Schema(
          {
            index: { type: Number, required: true, min: 0 },
            state: { type: String, enum: ['applied', 'rejected'], required: true },
            changeId: { type: String },
            at: { type: Date, required: true },
          },
          { _id: false },
        ),
      ],
      default: undefined,
    },
  },
  { timestamps: true },
);

runnerRunSchema.index({ id: 1, tenantId: 1 }, { unique: true });
/** A trigger that fires twice for the same cause starts one run, whatever the process. */
runnerRunSchema.index(
  { runnerId: 1, dedupeKey: 1 },
  { unique: true, partialFilterExpression: { dedupeKey: { $exists: true } } },
);
/** A Runner's history, newest first. */
runnerRunSchema.index({ runnerId: 1, startedAt: -1 });
/** An owner's history across Runners. */
runnerRunSchema.index({ user: 1, startedAt: -1 });
/** The latest checkpoint of one chat for one Runner. */
runnerRunSchema.index({ runnerId: 1, 'checkpoint.conversationId': 1, startedAt: -1 });
/** Claiming the next queued run. */
runnerRunSchema.index({ status: 1, notBefore: 1, startedAt: 1 });
/** Live runs, for reconciliation. */
runnerRunSchema.index({ status: 1, startedAt: 1 });

export default runnerRunSchema;
