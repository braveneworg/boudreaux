/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { tracingChannel } from 'node:diagnostics_channel';

import { logSlowOperations, resolveSlowQueryThresholdMs } from './slow-operation-log';

const { warn } = vi.hoisted(() => ({ warn: vi.fn() }));
vi.mock('./logger', () => ({ loggers: { database: { warn } } }));

const CALL = {
  operation: 'find',
  collection: 'releases',
  args: { filter: { email: 'private@example.com' } },
};

/** Make Mongoose's trace of one call that takes `tookMs`. */
const trace = async (tookMs: number, work: () => Promise<unknown> = async () => {}) => {
  const now = vi.spyOn(performance, 'now');
  now.mockReturnValueOnce(1000).mockReturnValueOnce(1000 + tookMs);
  await tracingChannel('mongoose:query')
    .tracePromise(work, { ...CALL })
    .catch(() => {});
  now.mockRestore();
};

let stop = (): void => {};

beforeEach(() => {
  stop = logSlowOperations(200);
});

afterEach(() => {
  stop();
  vi.unstubAllEnvs();
});

describe('logSlowOperations', () => {
  it('warns about a call over the threshold, with nothing it was called with', async () => {
    await trace(250.4);

    expect(warn.mock.calls).toEqual([
      [
        'Slow query',
        { collection: 'releases', operation: 'find', durationMs: 250, thresholdMs: 200 },
      ],
    ]);
  });

  it('is silent about a call under it', async () => {
    await trace(199);

    expect(warn).not.toHaveBeenCalled();
  });

  it('warns about a slow call that failed, once', async () => {
    await trace(200, () => Promise.reject(new Error('timed out')));

    expect(warn).toHaveBeenCalledOnce();
  });

  it('is silent once stopped', async () => {
    stop();

    await trace(250);

    expect(warn).not.toHaveBeenCalled();
  });
});

describe('resolveSlowQueryThresholdMs', () => {
  it.each([
    ['1500', 1500],
    ['', 200],
    ['abc', 200],
    ['0', 200],
    ['-5', 200],
  ])('reads SLOW_QUERY_MS=%j as %i', (value, expected) => {
    vi.stubEnv('SLOW_QUERY_MS', value);

    expect(resolveSlowQueryThresholdMs()).toBe(expected);
  });
});
