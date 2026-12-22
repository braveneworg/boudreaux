/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { closeDataConnection, dataModel } from '@/lib/mongoose';
import {
  deleteRows,
  insertRow,
  readRow,
  requireContractDatabaseUrl,
} from '@/test-utils/contract-db/contract-database';

import { runQuery } from './map-mongo-error';

vi.mock('server-only', () => ({}));

// Contract: an update is held to the schema as a create is (ADR-0036), with
// no word from the caller: a value outside a field's list, and nothing for a
// field every row must have, are refused and nothing is stored. Runs only
// under `pnpm run test:db`.

const prefix = `__contract:${randomUUID()}:`;

let id: string;

beforeAll(() => {
  requireContractDatabaseUrl();
});

beforeEach(async () => {
  id = await insertRow('video', {
    title: `${prefix}video`,
    artist: 'x',
    category: 'MUSIC',
    s3Key: `${prefix}key`,
    fileName: 'video.mp4',
    mimeType: 'video/mp4',
  });
});

afterAll(async () => {
  await deleteRows('video', { title: { startsWith: prefix } });
  await closeDataConnection();
});

const REFUSED = [
  ['a word outside the list', { category: 'OPERA' }, 'Invalid value at category'],
  ['nothing for a required field', { title: null }, 'Invalid value at title'],
] as const;

describe('an update (Docker Mongo contract)', () => {
  it.each(REFUSED)('refuses %s, and stores nothing', async (_what, change, message) => {
    const updating = runQuery(async () => {
      await dataModel('video').updateOne({ _id: id }, { $set: { ...change, artist: 'y' } });
    });

    await expect(updating).rejects.toMatchObject({ name: 'DataError', message });
    expect(await readRow('video', id, ['artist'])).toEqual({ artist: 'x' });
  });

  it.each(REFUSED)('refuses %s when it reads the row back too', async (_what, change, message) => {
    const updating = runQuery(async () => {
      await dataModel('video').findOneAndUpdate({ _id: id }, { $set: change }).lean();
    });

    await expect(updating).rejects.toMatchObject({ name: 'DataError', message });
  });

  it('refuses many at once', async () => {
    const updating = dataModel('video').updateMany({ _id: id }, { $set: { category: 'OPERA' } });

    await expect(updating).rejects.toThrow(/category/);
  });
});
