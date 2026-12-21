/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { dataModel } from '@/lib/mongoose';
import { deleteRows, insertRow } from '@/test-utils/contract-db/contract-database';

import { featuredArtistWhere, featuredWindowAt } from './featured-artist-filter';
import { containsText } from './filter-kit';

// Contract: `featuredArtistWhere` and the window fragment match exactly the
// rows the rule says on a real MongoDB, for every way `publishedOn` and
// `featuredUntil` can be stored. Runs only under `pnpm run test:db`.

const NOW = new Date('2026-06-01T00:00:00.000Z');
const PAST = new Date('2026-01-01T00:00:00.000Z');
const FUTURE = new Date('2026-12-01T00:00:00.000Z');

type PublishedStorage = 'absent' | 'null' | 'set';
type UntilStorage = 'absent' | 'null' | 'past' | 'future';

const PUBLISHED: PublishedStorage[] = ['absent', 'null', 'set'];
const UNTIL: UntilStorage[] = ['absent', 'null', 'past', 'future'];

const publishedFor = (storage: PublishedStorage): Date | null | undefined =>
  storage === 'set' ? PAST : storage === 'null' ? null : undefined;
const untilFor = (storage: UntilStorage): Date | null | undefined =>
  storage === 'past' ? PAST : storage === 'future' ? FUTURE : storage === 'null' ? null : undefined;

const prefix = `__contract:${randomUUID()}:`;
const nameOf = (published: PublishedStorage, until: UntilStorage): string =>
  `${prefix}publishedOn=${published}:featuredUntil=${until}`;

// The storage-pair rows; one extra row, featured in the future, sits outside.
const PAIR_ROWS = `${prefix}publishedOn=`;
const FEATURED_AHEAD = `${prefix}featuredOn=future`;

const expectNames = (
  predicate: (published: PublishedStorage, until: UntilStorage) => boolean
): string[] =>
  PUBLISHED.flatMap((published) =>
    UNTIL.filter((until) => predicate(published, until)).map((until) => nameOf(published, until))
  ).sort();

/** The names of the rows named from `scope` that `filter` matches. */
const namesMatching = async (scope: string, filter: object): Promise<string[]> => {
  const rows = await dataModel('featuredArtist')
    .find({ displayName: containsText(scope), ...filter }, { displayName: 1 })
    .lean();
  return rows.map(({ displayName }) => displayName ?? '').sort();
};

const findNames = (filter: object): Promise<string[]> => namesMatching(PAIR_ROWS, filter);

beforeAll(async () => {
  // One row per (publishedOn, featuredUntil) storage pair, all featured in the
  // past. A field given as `undefined` is absent from the document.
  for (const published of PUBLISHED) {
    for (const until of UNTIL) {
      await insertRow('featuredArtist', {
        displayName: nameOf(published, until),
        featuredOn: PAST,
        publishedOn: publishedFor(published),
        featuredUntil: untilFor(until),
      });
    }
  }
  await insertRow('featuredArtist', {
    displayName: FEATURED_AHEAD,
    featuredOn: FUTURE,
    publishedOn: PAST,
  });
});

afterAll(async () => {
  await deleteRows('featuredArtist', { displayName: { startsWith: prefix } });
});

describe('featuredArtistWhere (Docker Mongo contract)', () => {
  it('seeds one row per storage pair', async () => {
    expect(await findNames({})).toEqual(expectNames(() => true));
  });

  it('unpublished matches absent and null publishedOn; published only a set one', async () => {
    expect(await findNames(featuredArtistWhere.unpublished)).toEqual(
      expectNames((published) => published !== 'set')
    );
    expect(await findNames(featuredArtistWhere.published)).toEqual(
      expectNames((published) => published === 'set')
    );
  });

  // Under Prisma a bare null missed the absent row, the defect the
  // fragments were written for. MongoDB reads an absent field as null, so a
  // bare null now matches both, as the kit's isUnset does.
  it('a bare null filter matches the absent row as well as the null one', async () => {
    expect(await findNames({ featuredUntil: null })).toEqual(
      expectNames((_, until) => until === 'null' || until === 'absent')
    );
  });

  it('the window at now keeps an open-ended or future featuredUntil and drops a past one', async () => {
    expect(await findNames(featuredWindowAt(NOW))).toEqual(
      expectNames((_, until) => until !== 'past')
    );
  });

  it('the window at now excludes a row whose featuredOn is still ahead', async () => {
    expect(await namesMatching(FEATURED_AHEAD, featuredWindowAt(NOW))).toEqual([]);
  });
});
