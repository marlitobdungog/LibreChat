require('dotenv').config();
const mongoose = require('mongoose');
const { createRunnerIndexes } = require('@librechat/data-schemas');
const connect = require('./connect');

/**
 * Creates the Runner and RunnerRun collections' indexes. Additive and idempotent; safe to run
 * while the server is up. Nothing is backfilled: Runners are new records.
 *
 * Usage: npm run migrate:runner-indexes
 */
(async () => {
  let exitCode = 0;
  try {
    await connect();
    console.log(JSON.stringify(await createRunnerIndexes(mongoose.connection), null, 2));
  } catch (error) {
    console.error('Runner index migration failed:', error);
    exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
  process.exit(exitCode);
})();
