/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { dataModel } from '@/lib/mongoose';
import { deleteRows, insertRow } from '@/test-utils/contract-db/contract-database';

import { digitalFormatFilter } from './digital-format-filter';

// Contract: `digitalFormatFilter` matches exactly the rows the rule says on a
// real MongoDB, for every way `deletedAt` can be stored. Runs only under
// `pnpm run test:db`.

type Storage = 'absent' | 'null' | 'set';

const STORAGES: Storage[] = ['absent', 'null', 'set'];
const SET_AT = new Date('2026-01-01T00:00:00.000Z');

const dateFor = (storage: Storage): Date | null | undefined =>
  storage === 'set' ? SET_AT : storage === 'null' ? null : undefined;

const prefix = `__contract:${randomUUID()}:`;
let releaseId = '';

const expectTypes = (predicate: (storage: Storage) => boolean): string[] =>
  STORAGES.filter(predicate)
    .map((storage) => `deletedAt=${storage}`)
    .sort();

const findTypes = async (filter: object): Promise<string[]> => {
  const rows = await dataModel('releaseDigitalFormat')
    .find({ releaseId, ...filter }, { formatType: 1 })
    .lean();
  return rows.map(({ formatType }) => String(formatType)).sort();
};

beforeAll(async () => {
  releaseId = await insertRow('release', {
    title: `${prefix}release`,
    releasedOn: SET_AT,
    coverArt: 'https://cdn.example.com/contract.webp',
  });

  // One row per storage, keyed by `formatType` (unique per release). A field
  // given as `undefined` is absent from the document.
  for (const storage of STORAGES) {
    await insertRow('releaseDigitalFormat', {
      releaseId,
      formatType: `deletedAt=${storage}`,
      deletedAt: dateFor(storage),
    });
  }
});

afterAll(async () => {
  await deleteRows('releaseDigitalFormat', { releaseId });
  await deleteRows('release', { title: { startsWith: prefix } });
});

describe('digitalFormatFilter (Docker Mongo contract)', () => {
  it('seeds one row per storage', async () => {
    expect(await findTypes({})).toEqual(expectTypes(() => true));
  });

  it('active matches absent and null deletedAt, never a set one', async () => {
    expect(await findTypes(digitalFormatFilter.active)).toEqual(
      expectTypes((storage) => storage !== 'set')
    );
  });
});
