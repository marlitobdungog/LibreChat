import { Model } from 'mongoose';
import type { IRunnerChangeDocument, IRunnerDocument, IRunnerRunDocument } from '~/types/runner';
import { applyTenantIsolation } from '~/models/plugins/tenantIsolation';
import runnerChangeSchema from '~/schema/runnerChange';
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

export function createRunnerChangeModel(
  mongoose: typeof import('mongoose'),
): Model<IRunnerChangeDocument> {
  applyTenantIsolation(runnerChangeSchema);
  return (
    mongoose.models.RunnerChange ||
    mongoose.model<IRunnerChangeDocument>('RunnerChange', runnerChangeSchema)
  );
}
