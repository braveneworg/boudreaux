/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { MODEL_DEFINITIONS } from '@fakefour/data-models';
import { ObjectId } from 'mongodb';

import { dataConnection } from '@/lib/mongoose';

import { AUTH_COLLECTIONS, authDatabase } from './auth-database';

import type { BetterAuthOptions } from 'better-auth';
import type { Connection } from 'mongoose';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/mongoose', () => ({ dataConnection: vi.fn() }));

const USER_ID = '65a1b2c3d4e5f6a7b8c9d0e1';
const OPTIONS: BetterAuthOptions = {
  ...AUTH_COLLECTIONS,
  advanced: { database: { generateId: false } },
};
const byId = { model: 'user', where: [{ field: 'id', value: USER_ID }] };
const storedUser = { _id: new ObjectId(USER_ID), name: 'Ada' };

/** Answer `dataConnection()` with this much of a connection. */
const connectTo = (connection: Partial<Record<'asPromise', () => Promise<unknown>>>): void => {
  // Safe: the module reads only `asPromise`, and `db` of what it answers.
  vi.mocked(dataConnection).mockReturnValue(connection as unknown as Connection);
};

/** A database whose collections have this one method, answering `answer`. */
const storing = (method: string, answer: unknown) => {
  const call = vi.fn((..._given: unknown[]) => answer);
  const collection = vi.fn((_name: string) => ({ [method]: call }));
  connectTo({ asPromise: async () => ({ db: { collection } }) });
  return { call, collection };
};

describe('authDatabase', () => {
  it('opens no connection until better-auth asks for something', () => {
    authDatabase(OPTIONS);

    expect(dataConnection).not.toHaveBeenCalled();
  });

  it('works on the collection the model is stored in', async () => {
    const { collection } = storing('aggregate', { toArray: async () => [] });

    await authDatabase(OPTIONS).findOne(byId);

    expect(collection.mock.calls).toEqual([[MODEL_DEFINITIONS.user.collection]]);
  });

  it('reads a row through the driver', async () => {
    const { call } = storing('aggregate', { toArray: async () => [storedUser] });

    const found = await authDatabase(OPTIONS).findOne(byId);

    expect(call.mock.calls[0]?.[0]).toEqual([
      { $match: { _id: new ObjectId(USER_ID) } },
      { $limit: 1 },
    ]);
    expect(found).toMatchObject({ id: USER_ID, name: 'Ada' });
  });

  it('stores a new row', async () => {
    const { call } = storing('insertOne', { insertedId: new ObjectId(USER_ID) });

    await authDatabase(OPTIONS).create({ model: 'user', data: { name: 'Ada' } });

    expect(call.mock.calls[0]?.[0]).toMatchObject({ name: 'Ada' });
  });

  it('changes one row, and answers it changed', async () => {
    const { call } = storing('findOneAndUpdate', { value: storedUser });

    const changed = await authDatabase(OPTIONS).update({ ...byId, update: { name: 'Ada' } });

    expect(call.mock.calls[0]?.slice(0, 2)).toMatchObject([
      { _id: new ObjectId(USER_ID) },
      { $set: { name: 'Ada' } },
    ]);
    expect(changed).toMatchObject({ id: USER_ID, name: 'Ada' });
  });

  it('changes several rows', async () => {
    storing('updateMany', { modifiedCount: 2 });

    expect(await authDatabase(OPTIONS).updateMany({ ...byId, update: { name: 'Ada' } })).toBe(2);
  });

  it('deletes one row', async () => {
    const { call } = storing('deleteOne', { deletedCount: 1 });

    await authDatabase(OPTIONS).delete(byId);

    expect(call.mock.calls[0]?.[0]).toEqual({ _id: new ObjectId(USER_ID) });
  });

  it('deletes several rows', async () => {
    storing('deleteMany', { deletedCount: 3 });

    expect(await authDatabase(OPTIONS).deleteMany(byId)).toBe(3);
  });

  it('takes a row out, for the one caller that may use it', async () => {
    storing('findOneAndDelete', { value: storedUser });

    expect(await authDatabase(OPTIONS).consumeOne(byId)).toMatchObject({ id: USER_ID });
  });

  it('makes no index better-auth declares: the index script makes them all', async () => {
    const { call } = storing('insertOne', { insertedId: new ObjectId(USER_ID) });
    const withIndex: BetterAuthOptions = {
      ...OPTIONS,
      plugins: [
        { id: 'indexed', schema: { user: { fields: {}, indexes: [{ fields: ['email'] }] } } },
      ],
    };

    await authDatabase(withIndex).create({ model: 'user', data: { name: 'Ada' } });

    expect(call).toHaveBeenCalledOnce();
  });

  it('fails the request when the database cannot be reached', async () => {
    connectTo({ asPromise: async () => Promise.reject(new Error('unreachable')) });

    await expect(authDatabase(OPTIONS).findOne(byId)).rejects.toThrow('unreachable');
  });

  it('fails the request when the connection is closed as it is asked', async () => {
    connectTo({ asPromise: async () => ({ db: undefined }) });

    await expect(authDatabase(OPTIONS).findOne(byId)).rejects.toThrow('closed');
  });
});
