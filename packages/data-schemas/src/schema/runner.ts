import { Schema } from 'mongoose';
import { RUNNER_APPROVALS, RUNNER_DISABLED_REASONS, RUNNER_TRIGGER_TYPES } from '~/types/runner';
import type { IRunnerDocument } from '~/types/runner';

const triggerSchema = new Schema(
  {
    type: { type: String, enum: RUNNER_TRIGGER_TYPES, required: true },
    cron: { type: String, maxlength: 256 },
    timezone: { type: String, maxlength: 80 },
    event: { type: String, maxlength: 128 },
    eventParams: { type: Schema.Types.Mixed, default: undefined },
    debounceMs: { type: Number, min: 0 },
  },
  { _id: false },
);

const runnerSchema: Schema<IRunnerDocument> = new Schema(
  {
    id: { type: String, required: true },
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    tenantId: { type: String, index: true },
    name: { type: String, required: true, maxlength: 256 },
    enabled: { type: Boolean, default: true, required: true },
    disabledReason: { type: String, enum: RUNNER_DISABLED_REASONS },
    agent_id: { type: String },
    templateId: { type: String, required: true, maxlength: 128 },
    templateVersion: { type: String, required: true, maxlength: 32 },
    trigger: { type: triggerSchema, required: true },
    scheduleId: { type: String },
    prompt: { type: String, required: true, maxlength: 32000 },
    variables: { type: Schema.Types.Mixed, default: () => ({}) },
    tools: { type: [String], default: [] },
    modelId: { type: String, required: true, maxlength: 128 },
    output: {
      type: new Schema(
        {
          kind: { type: String, enum: ['proposals'], required: true },
          schema: { type: String, required: true, maxlength: 128 },
          approval: { type: String, enum: RUNNER_APPROVALS, required: true },
        },
        { _id: false },
      ),
      required: true,
    },
    limits: {
      type: new Schema(
        {
          maxCostUsd: { type: Number, required: true, min: 0 },
          timeoutMs: { type: Number, required: true, min: 1000 },
          maxChangesPerRun: { type: Number, required: true, min: 0 },
        },
        { _id: false },
      ),
      required: true,
    },
    configRevision: { type: Number, default: 0, min: 0 },
    failureCount: { type: Number, default: 0, min: 0 },
    lastRunAt: { type: Date },
  },
  { timestamps: true },
);

runnerSchema.index({ id: 1, tenantId: 1 }, { unique: true });
/** An owner's Runners, newest first. */
runnerSchema.index({ user: 1, createdAt: -1 });
/** The trigger hosts look up enabled Runners of one trigger type (and event). */
runnerSchema.index({ enabled: 1, 'trigger.type': 1, 'trigger.event': 1 });
runnerSchema.index(
  { scheduleId: 1 },
  { partialFilterExpression: { scheduleId: { $exists: true } } },
);

export default runnerSchema;
