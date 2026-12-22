/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { dataConnection } from '@/lib/mongoose';

import { checkDatabaseHealth } from './database-health';

vi.mock('@/lib/mongoose', () => ({ dataConnection: vi.fn() }));

/** A connection whose database answers a ping with `ping`, once it is open. */
const connectionWith = (ping: () => Promise<unknown>, open = async () => {}): void => {
  // Safe: the check reads only `asPromise`, and `db` of what it answers.
  vi.mocked(dataConnection).mockReturnValueOnce({
    asPromise: async () => {
      await open();
      return { db: { command: ping } };
    },
  } as unknown as ReturnType<typeof dataConnection>);
};

describe('checkDatabaseHealth', () => {
  it('waits for the connection, then pings', async () => {
    const ping = vi.fn(async () => ({ ok: 1 }));
    connectionWith(ping);

    expect(await checkDatabaseHealth()).toEqual({ healthy: true, latency: expect.any(Number) });
    expect(ping).toHaveBeenCalledWith({ ping: 1 });
  });

  it.each([
    [new Error('connect ECONNREFUSED'), 'connect ECONNREFUSED'],
    ['down', 'Unknown database error'],
  ])('answers why when the connection cannot be opened: %s', async (failure, error) => {
    const ping = vi.fn();
    connectionWith(ping, () => Promise.reject(failure));

    expect(await checkDatabaseHealth()).toEqual({ healthy: false, error });
    expect(ping).not.toHaveBeenCalled();
  });

  it('answers why when no connection can be made at all', async () => {
    vi.mocked(dataConnection).mockImplementationOnce(() => {
      throw new Error('DATABASE_URL is not set');
    });

    expect(await checkDatabaseHealth()).toEqual({
      healthy: false,
      error: 'DATABASE_URL is not set',
    });
  });
});
