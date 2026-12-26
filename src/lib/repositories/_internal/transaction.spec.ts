/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { MongoServerError } from 'mongodb';

import { dataConnection } from '@/lib/mongoose';

import { repository } from './repository';
import { runTransaction } from './transaction';

import type { Connection } from 'mongoose';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/mongoose', () => ({ dataConnection: vi.fn() }));

const SESSION = { id: 'session' };

/** A connection whose transaction runs the work once, with {@link SESSION}. */
const connectionRunning = (): Connection => {
  const connection = {
    transaction: vi.fn((work: (session: unknown) => Promise<unknown>) => work(SESSION)),
  };
  // Safe: runTransaction asks the connection for nothing but `transaction`.
  return connection as unknown as Connection;
};

describe('runTransaction', () => {
  it('runs the work in the connection’s transaction, with its session', async () => {
    vi.mocked(dataConnection).mockReturnValueOnce(connectionRunning());

    await expect(runTransaction((session) => Promise.resolve(session))).resolves.toBe(SESSION);
  });

  it('lets a failure through as the database threw it', async () => {
    vi.mocked(dataConnection).mockReturnValueOnce(connectionRunning());
    const duplicate = new MongoServerError({ code: 11000, errmsg: 'E11000 index: Tag_name_key' });

    await expect(runTransaction(() => Promise.reject(duplicate))).rejects.toBe(duplicate);
  });

  it('has its failure leave a declared repository’s method as a DataError', async () => {
    vi.mocked(dataConnection).mockReturnValueOnce(connectionRunning());
    const duplicate = new MongoServerError({ code: 11000, errmsg: 'E11000 index: Tag_name_key' });
    const { write } = repository({
      write: (): Promise<void> => runTransaction(() => Promise.reject(duplicate)),
    });

    await expect(write()).rejects.toMatchObject({
      name: 'DataError',
      code: 'DUPLICATE',
      cause: duplicate,
    });
  });
});
