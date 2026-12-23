import { Model } from 'mongoose';
import type { IRunnerDocument, IRunnerRunDocument } from '~/types/runner';
import { applyTenantIsolation } from '~/models/plugins/tenantIsolation';
import runnerRunSchema from '~/schema/runnerRun';
import runnerSchema from '~/schema/runner';

export function createRunnerModel(mongoose: typeof import('mongoose')): Model<IRunnerDocument> {
  applyTenantIsolation(runnerSchema);
  return mongoose.models.Runner || mongoose.model<IRunnerDocument>('Runner', runnerSchema);
}

export function createRunnerRunModel(
  mongoose: typeof import('mongoose'),
): Model<IRunnerRunDocument> {
  applyTenantIsolation(runnerRunSchema);
  return (
    mongoose.models.RunnerRun || mongoose.model<IRunnerRunDocument>('RunnerRun', runnerRunSchema)
  );
}
