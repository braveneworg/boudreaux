/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { closeDataConnection, dataConnection, dataModel } from '@/lib/mongoose';
import { loggers } from '@/lib/utils/logger';

import { checkDatabaseHealth } from './database-health';
import { logSlowOperations } from './slow-operation-log';

// Contract: what the application's own connection tells an operator. The
// health check asks the real database, and the slow-operation log hears every
// kind of call Mongoose makes: the names of its tracing channels are its own,
// and nothing would fail if one changed but this spec. Runs only under
// `pnpm run test:db`.

const NOTHING_THERE = 'mongodb://localhost:1/none?serverSelectionTimeoutMS=100';
/** The threshold of the log under test: no call is faster, so it warns of every one. */
const EVERY_CALL_MS = 0;
/**
 * The threshold of a second log, which stands in for the application's own:
 * that one starts with the connection and warns through the same logger, of
 * the calls a slow machine makes it wait 200 ms for. Under 0, so this one
 * warns of every call on any machine, and no other log has its threshold.
 */
const SECOND_LOG_MS = -1;
const EACH_KIND = ['find', 'updateOne', 'aggregate', 'bulkWrite', 'save', 'insertMany'].map(
  (operation) => ['Slow query', operation]
);

afterEach(async () => {
  vi.unstubAllEnvs();
  await closeDataConnection();
});

describe('the database health check (Docker Mongo contract)', () => {
  it('is healthy, with the time the answer took', async () => {
    expect(await checkDatabaseHealth()).toEqual({ healthy: true, latency: expect.any(Number) });
  });

  it('is unhealthy, with the reason, when the database cannot be reached', async () => {
    vi.spyOn(loggers.database, 'error').mockImplementation(() => {});
    vi.stubEnv('DATABASE_URL', NOTHING_THERE);

    expect(await checkDatabaseHealth()).toEqual({
      healthy: false,
      error: expect.stringContaining('ECONNREFUSED'),
    });
  });
});

describe('the slow-operation log (Docker Mongo contract)', () => {
  it('hears each kind of call the repositories make', async ({ onTestFinished }) => {
    const warned = vi.spyOn(loggers.database, 'warn').mockImplementation(() => {});
    await dataConnection().asPromise();
    const missing = { name: '__contract: nobody has this name' };
    const producers = dataModel('producer');
    const session = await dataConnection().startSession();

    /** What one log warned of, in order: each warning carries the threshold of the log it is from. */
    const warnedBy = (thresholdMs: number): unknown[][] =>
      warned.mock.calls
        .filter(([, fields]) => Reflect.get(Object(fields), 'thresholdMs') === thresholdMs)
        .map(([message, fields]) => [message, Reflect.get(Object(fields), 'operation')]);

    onTestFinished(logSlowOperations(SECOND_LOG_MS));
    const stop = logSlowOperations(EVERY_CALL_MS);
    try {
      await producers.find(missing).lean();
      await producers.updateOne(missing, { $set: { createdBy: null } });
      await producers.aggregate([{ $match: missing }]);
      await producers.bulkWrite([{ deleteOne: { filter: missing } }]);
      await session
        .withTransaction(async () => {
          await producers.create([{ name: missing.name }], { session });
          await producers.insertMany([{ name: `${missing.name} 2` }], { session });
          throw new Error('stored nothing');
        })
        .catch(() => {});
    } finally {
      stop();
      await session.endSession();
    }
    await producers.find(missing).lean();

    expect(warnedBy(EVERY_CALL_MS)).toEqual(EACH_KIND);
    // The second log warned of each of them too, and of the call after the first stopped.
    expect(warnedBy(SECOND_LOG_MS)).toEqual([...EACH_KIND, ['Slow query', 'find']]);
  });
});
