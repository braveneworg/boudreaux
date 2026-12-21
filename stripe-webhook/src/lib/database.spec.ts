/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { MODEL_DEFINITIONS } from '@fakefour/data-models';
import mongoose, { type Schema } from 'mongoose';

import type * as DatabaseModule from './database.js';
import type * as MongooseLibrary from 'mongoose';

const DATABASE_URL = 'mongodb://localhost:27018/unit';

vi.mock('./secrets.js', () => ({ getSecrets: () => ({ databaseUrl: DATABASE_URL }) }));
vi.mock('mongoose', async (importOriginal) => {
  const actual = await importOriginal<typeof MongooseLibrary>();
  return {
    ...actual,
    default: Object.assign(Object.create(actual.default), { createConnection: vi.fn() }),
  };
});

const openUri = vi.fn();
const model = vi.fn((name: string, _schema: Schema) => ({ modelName: name }));

/** The module as a new Lambda container loads it. */
const coldStart = async (): Promise<typeof DatabaseModule> => {
  vi.resetModules();
  return import('./database.js');
};

beforeEach(() => {
  const connection = { model, openUri };
  openUri.mockResolvedValue(connection);
  // Safe: the module calls only these two methods.
  vi.mocked(mongoose.createConnection).mockReturnValue(
    connection as unknown as MongooseLibrary.Connection
  );
});

describe('dataModel', () => {
  it('answers the model once the connection is open', async () => {
    const { dataModel } = await coldStart();

    expect(await dataModel('releasePurchase')).toEqual({ modelName: 'ReleasePurchase' });
    expect(openUri).toHaveBeenCalledWith(DATABASE_URL, expect.any(Object));
  });

  it('registers every model with its schema', async () => {
    const { dataModel } = await coldStart();

    await dataModel('user');

    const registered = model.mock.calls.map(([name, schema]) => [name, schema?.get('collection')]);
    expect(registered.slice(0, -1)).toEqual(
      Object.values(MODEL_DEFINITIONS).map(({ name, collection }) => [name, collection])
    );
  });

  it('opens one connection for the life of the container', async () => {
    const { dataModel } = await coldStart();

    await Promise.all([dataModel('user'), dataModel('release')]);
    await dataModel('user');

    expect(openUri).toHaveBeenCalledOnce();
  });

  it('makes no index or collection, and gives up before the Lambda is cut off', async () => {
    const { dataModel } = await coldStart();

    await dataModel('user');

    expect(openUri.mock.calls[0]?.[1]).toEqual({
      autoIndex: false,
      autoCreate: false,
      bufferCommands: false,
      serverSelectionTimeoutMS: 10_000,
    });
  });

  it('passes a failed connection on, and tries again at the next event', async () => {
    const { dataModel } = await coldStart();
    openUri.mockRejectedValueOnce(new Error('unreachable'));

    await expect(dataModel('user')).rejects.toThrow('unreachable');

    expect(await dataModel('user')).toEqual({ modelName: 'User' });
  });
});

describe('isDuplicate', () => {
  it.each([
    ['a duplicate key', Object.assign(new Error('E11000'), { code: 11000 }), true],
    ['another failure of the server', Object.assign(new Error('no'), { code: 50 }), false],
    ['any other error', new Error('no'), false],
    ['what is no error', 'E11000', false],
  ])('tells %s', async (_name, error, expected) => {
    const { isDuplicate } = await coldStart();

    expect(isDuplicate(error)).toBe(expected);
  });
});
