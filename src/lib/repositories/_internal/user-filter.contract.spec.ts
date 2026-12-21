/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { dataModel } from '@/lib/mongoose';
import { deleteRows, findRowIds, insertRow } from '@/test-utils/contract-db/contract-database';
import type { RowMatch } from '@/test-utils/contract-db/documents';

import { userFilter } from './user-filter';

// Contract: `userFilter.hasPhone` matches exactly the rows the rule says on a
// real MongoDB, for every way `phone` can be stored. Runs only under
// `pnpm run test:db`.

type Storage = 'absent' | 'null' | 'empty' | 'set';

const STORAGES: Storage[] = ['absent', 'null', 'empty', 'set'];

const phoneFor = (storage: Storage): string | null | undefined =>
  storage === 'set'
    ? '+15550001234'
    : storage === 'empty'
      ? ''
      : storage === 'null'
        ? null
        : undefined;

const prefix = `__contract:${randomUUID()}:`;
const emailOf = (storage: Storage): string => `${prefix}phone=${storage}@example.com`;

const scope = (): RowMatch<'user'> => ({ email: { startsWith: prefix } });

const expectEmails = (predicate: (storage: Storage) => boolean): string[] =>
  STORAGES.filter(predicate).map(emailOf).sort();

const findEmails = async (filter: object): Promise<string[]> => {
  const ids = await findRowIds('user', scope());
  const rows = await dataModel('user')
    .find({ _id: { $in: ids }, ...filter }, { email: 1 })
    .lean();
  return rows.map(({ email }) => email).sort();
};

beforeAll(async () => {
  // One user per storage; a field given as `undefined` is absent from the document.
  for (const storage of STORAGES) {
    await insertRow('user', {
      email: emailOf(storage),
      name: 'contract',
      phone: phoneFor(storage),
    });
  }
});

afterAll(async () => {
  await deleteRows('user', scope());
});

describe('userFilter (Docker Mongo contract)', () => {
  it('seeds one row per storage', async () => {
    expect(await findEmails({})).toEqual(expectEmails(() => true));
  });

  it('hasPhone matches only a set, non-empty phone — not-null alone drops the absent row', async () => {
    expect(await findEmails(userFilter.hasPhone)).toEqual(
      expectEmails((storage) => storage === 'set')
    );
  });

  it('not-null alone already excludes the absent row', async () => {
    expect(await findEmails({ phone: { $ne: null } })).toEqual(
      expectEmails((storage) => storage === 'set' || storage === 'empty')
    );
  });
});
