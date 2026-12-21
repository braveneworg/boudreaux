/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { MODEL_DEFINITIONS } from '@fakefour/data-models';

import type * as MongooseModule from '@/lib/mongoose';

import type * as MongooseLibrary from 'mongoose';

vi.mock('server-only', () => ({}));

const { logSlowOperations } = vi.hoisted(() => ({ logSlowOperations: vi.fn() }));
vi.mock('@/lib/utils/slow-operation-log', () => ({ logSlowOperations }));

/** What the module asks of a connection, recorded. */
interface FakeConnection {
  readyState: number;
  model: ReturnType<typeof vi.fn>;
  openUri: ReturnType<typeof vi.fn>;
  close: ReturnType<typeof vi.fn>;
}

const DISCONNECTED = 0;
const CONNECTING = 2;

const connections: FakeConnection[] = [];

/** What opening a connection ends in. */
let opening: () => Promise<void> = () => Promise.resolve();

const fakeConnection = (): FakeConnection => {
  const connection: FakeConnection = {
    readyState: CONNECTING,
    model: vi.fn((name: string) => ({ modelName: name })),
    openUri: vi.fn(() => opening()),
    close: vi.fn(() => Promise.resolve()),
  };
  connections.push(connection);
  return connection;
};

vi.mock('mongoose', async (importOriginal) => {
  const actual = await importOriginal<typeof MongooseLibrary>();
  return {
    ...actual,
    default: { ...actual.default, createConnection: vi.fn(() => fakeConnection()) },
  };
});

const URL = 'mongodb://localhost:27018/unit';

/** The module, loaded afresh with nothing kept from an earlier case. */
const loadModule = async (): Promise<typeof MongooseModule> => {
  Reflect.deleteProperty(globalThis, 'dataConnection');
  Reflect.deleteProperty(globalThis, 'logsSlowOperations');
  vi.resetModules();
  return import('@/lib/mongoose');
};

beforeEach(() => {
  connections.length = 0;
  opening = () => Promise.resolve();
  vi.stubEnv('DATABASE_URL', URL);
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('the application connection', () => {
  it('is not made on import', async () => {
    await loadModule();

    expect(connections).toHaveLength(0);
  });

  it('is made on first use, opened to DATABASE_URL with no index or collection made', async () => {
    const { dataConnection } = await loadModule();

    dataConnection();

    expect(connections[0]?.openUri.mock.calls).toEqual([
      [URL, { autoIndex: false, autoCreate: false }],
    ]);
  });

  it('registers every model on it, under its Prisma name', async () => {
    const { dataConnection } = await loadModule();

    dataConnection();

    const registered = connections[0]?.model.mock.calls.map(([name]) => String(name));
    expect(registered?.sort()).toEqual(
      Object.values(MODEL_DEFINITIONS)
        .map(({ name }) => name)
        .sort()
    );
  });

  it('is made once and reused', async () => {
    const { dataConnection } = await loadModule();

    const first = dataConnection();
    const second = dataConnection();

    expect({ same: first === second, made: connections.length }).toEqual({ same: true, made: 1 });
  });

  it('starts the slow-operation log once, however many copies of the module connect', async () => {
    const { closeDataConnection, dataConnection } = await loadModule();
    dataConnection();
    await closeDataConnection();
    dataConnection();
    vi.resetModules();
    const copy = await import('@/lib/mongoose');
    copy.dataConnection();

    expect(logSlowOperations).toHaveBeenCalledOnce();
  });

  it('is opened again on the next use after a failed open', async () => {
    const { dataConnection } = await loadModule();
    dataConnection();
    const [connection] = connections;
    if (!connection) throw new Error('No connection was made');
    connection.readyState = DISCONNECTED;

    dataConnection();

    expect(connection.openUri).toHaveBeenCalledTimes(2);
  });

  it('logs a failed open instead of leaving it unhandled', async () => {
    const failure = new Error('connect ECONNREFUSED');
    opening = () => Promise.reject(failure);
    const { dataConnection } = await loadModule();
    // The logger the module just loaded, not one from before the reset.
    const { loggers } = await import('@/lib/utils/logger');
    const logged = vi.spyOn(loggers.database, 'error').mockImplementation(() => {});

    dataConnection();
    await vi.waitFor(() => expect(logged).toHaveBeenCalled());

    expect(logged).toHaveBeenCalledWith('Could not open the database connection', failure);
  });

  it('refuses to start without DATABASE_URL', async () => {
    vi.stubEnv('DATABASE_URL', '');
    const { dataConnection } = await loadModule();

    expect(() => dataConnection()).toThrow('DATABASE_URL is not set');
  });

  it('is closed, and made afresh on the next use', async () => {
    const { closeDataConnection, dataConnection } = await loadModule();
    dataConnection();

    await closeDataConnection();
    dataConnection();

    expect({ closed: connections[0]?.close.mock.calls.length, made: connections.length }).toEqual({
      closed: 1,
      made: 2,
    });
  });
});

describe('a model', () => {
  it('is the one registered under its Prisma name', async () => {
    const { dataModel } = await loadModule();

    expect(dataModel('playlistItem')).toEqual({ modelName: 'PlaylistItem' });
  });
});
