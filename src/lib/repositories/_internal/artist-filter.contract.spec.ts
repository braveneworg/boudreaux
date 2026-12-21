/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { dataModel } from '@/lib/mongoose';
import { deleteRows, findRowIds, insertRow } from '@/test-utils/contract-db/contract-database';
import type { RowMatch } from '@/test-utils/contract-db/documents';

import { artistFilter, awaitingConfirmationGate, staysHiddenGate } from './artist-filter';

// Contract: the artist state filters and the ADR-0015 credit gates match
// exactly the rows the rule says on a real MongoDB, with `publishedOn` and
// `deletedOn` in each of their three storages. Which artists a release
// credits is `artist-credit-repository.contract.spec.ts`'s. Runs only under
// `pnpm run test:db`.

type Storage = 'absent' | 'null' | 'set';

const STORAGES: Storage[] = ['absent', 'null', 'set'];
const SET_AT = new Date('2026-01-01T00:00:00.000Z');

const dateFor = (storage: Storage): Date | null | undefined =>
  storage === 'set' ? SET_AT : storage === 'null' ? null : undefined;

interface SeededArtist {
  key: string;
  publishedOn: Storage;
  deletedOn: Storage;
}

const prefix = `__contract:${randomUUID()}:`;
const scope = { slug: { startsWith: prefix } } satisfies RowMatch<'artist'>;

const artists: SeededArtist[] = STORAGES.flatMap((publishedOn) =>
  STORAGES.map((deletedOn) => ({
    key: `publishedOn=${publishedOn} deletedOn=${deletedOn}`,
    publishedOn,
    deletedOn,
  }))
);

const expectKeys = (predicate: (artist: SeededArtist) => boolean): string[] =>
  artists
    .filter(predicate)
    .map(({ key }) => key)
    .sort();

const findKeys = async (filter: object): Promise<string[]> => {
  const ids = await findRowIds('artist', scope);
  const rows = await dataModel('artist')
    .find({ _id: { $in: ids }, ...filter }, { slug: 1 })
    .lean();
  return rows.map(({ slug }) => String(slug).slice(prefix.length)).sort();
};

beforeAll(async () => {
  // A field given as `undefined` is absent from the document.
  for (const artist of artists) {
    await insertRow('artist', {
      firstName: 'Contract',
      surname: artist.key,
      slug: `${prefix}${artist.key}`,
      publishedOn: dateFor(artist.publishedOn),
      deletedOn: dateFor(artist.deletedOn),
    });
  }
});

afterAll(async () => {
  await deleteRows('artist', scope);
});

describe('artistFilter (Docker Mongo contract)', () => {
  it('notDeleted matches absent and null deletedOn, never a set one', async () => {
    expect(await findKeys(artistFilter.notDeleted)).toEqual(
      expectKeys(({ deletedOn }) => deletedOn !== 'set')
    );
  });

  it('deleted matches only a set deletedOn', async () => {
    expect(await findKeys(artistFilter.deleted)).toEqual(
      expectKeys(({ deletedOn }) => deletedOn === 'set')
    );
  });

  it('unpublished matches absent and null publishedOn, never a set one', async () => {
    expect(await findKeys(artistFilter.unpublished)).toEqual(
      expectKeys(({ publishedOn }) => publishedOn !== 'set')
    );
  });
});

describe('ADR-0015 credit gates (Docker Mongo contract)', () => {
  it('awaiting confirmation: never published and not deleted', async () => {
    expect(await findKeys(awaitingConfirmationGate)).toEqual(
      expectKeys(({ publishedOn, deletedOn }) => publishedOn !== 'set' && deletedOn !== 'set')
    );
  });

  it('stays hidden: deleted, whatever publishedOn says', async () => {
    expect(await findKeys(staysHiddenGate)).toEqual(
      expectKeys(({ deletedOn }) => deletedOn === 'set')
    );
  });
});
