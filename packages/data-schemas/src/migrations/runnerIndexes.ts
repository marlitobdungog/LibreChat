import type { Connection } from 'mongoose';
import { createIndexesWithRetry } from '~/utils/retry';
import { createRunnerModel, createRunnerRunModel, createRunnerChangeModel } from '~/models/runner';

/**
 * Runners are additive: `runners` and `runnerruns` are new collections, so nothing existing
 * is rewritten and there is no backfill. What a deployment with `autoIndex` off needs is the
 * indexes, built with the same retry the other collections use. Idempotent.
 *
 * Usage: npm run migrate:runner-indexes
 */
export async function createRunnerIndexes(
  connection: Connection,
): Promise<{ collections: string[] }> {
  const mongoose = connection.base;
  const models = [
    createRunnerModel(mongoose),
    createRunnerRunModel(mongoose),
    createRunnerChangeModel(mongoose),
  ];
  for (const model of models) {
    await createIndexesWithRetry(model);
  }
  /* The collection names Mongoose derives from the model names. */
  return { collections: ['runners', 'runnerruns', 'runnerchanges'] };
}
