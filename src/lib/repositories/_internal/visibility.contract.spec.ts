/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { dataModel } from '@/lib/mongoose';
import { deleteRows, insertRow } from '@/test-utils/contract-db/contract-database';
import { rowsMatching, type FragmentWhere } from '@/test-utils/contract-db/data-library';
import type { RowMatch } from '@/test-utils/contract-db/documents';

import { containsText } from './filter-kit';
import { listedRelease, publicArtist } from './visibility';

// Contract: on a real MongoDB, each visibility rule's `where` and `filter`
// match exactly the rows the rule says, its predicate agrees with them on the
// rows Prisma and `lean()` hand back, and the `where` keeps working beside a
// caller's own `OR`. Each field a rule reads takes all three ways a nullable field can be
// stored: absent, explicit null, set. Runs only under `pnpm run test:db`.

/** How a nullable DateTime is written into the seeded document. */
type Storage = 'absent' | 'null' | 'set';

const STORAGES: Storage[] = ['absent', 'null', 'set'];
const SET_AT = new Date('2026-01-01T00:00:00.000Z');

const dateFor = (storage: Storage): Date | null | undefined =>
  storage === 'set' ? SET_AT : storage === 'null' ? null : undefined;

/** A seeded row, keyed by how its publication field and `deletedOn` were stored. */
interface SeededRow {
  key: string;
  published: Storage;
  deletedOn: Storage;
}

/** One row per storage pair of a rule's two fields. */
const rowsFor = (publicationField: string): SeededRow[] =>
  STORAGES.flatMap((published) =>
    STORAGES.map((deletedOn) => ({
      key: `${publicationField}=${published} deletedOn=${deletedOn}`,
      published,
      deletedOn,
    }))
  );

const keysWhere = (rows: SeededRow[], predicate: (row: SeededRow) => boolean): string[] =>
  rows
    .filter(predicate)
    .map(({ key }) => key)
    .sort();

/** Both rules ask for the same states: published, and not deleted. */
const isVisible = ({ published, deletedOn }: SeededRow): boolean =>
  published === 'set' && deletedOn !== 'set';

const prefix = `__contract:${randomUUID()}:`;
const releasePrefix = `${prefix}release:`;
const artistScope = { slug: { startsWith: prefix } } satisfies RowMatch<'artist'>;
// The release every artist is credited on is named outside this scope, so it
// is never one of the seeded releases.
const releaseScope = { title: { startsWith: releasePrefix } } satisfies RowMatch<'release'>;

const artists = rowsFor('publishedOn');
const releases = rowsFor('publishedAt');
let creditedReleaseId = '';

const artistKeys = (found: Array<{ slug: string }>): string[] =>
  found.map(({ slug }) => slug.slice(prefix.length)).sort();

const releaseKeys = (found: Array<{ title: string }>): string[] =>
  found.map(({ title }) => title.slice(releasePrefix.length)).sort();

const findArtistKeys = async (where: FragmentWhere<'artist'>): Promise<string[]> =>
  artistKeys(await rowsMatching.artist(artistScope, where));

const findReleaseKeys = async (where: FragmentWhere<'release'>): Promise<string[]> =>
  releaseKeys(await rowsMatching.release(releaseScope, where));

const filterArtists = (
  filter: object
): Promise<Array<{ slug: string; publishedOn?: Date | null; deletedOn?: Date | null }>> =>
  dataModel('artist')
    .find({ slug: containsText(prefix), ...filter }, { slug: 1, publishedOn: 1, deletedOn: 1 })
    .lean();

const filterReleases = (
  filter: object
): Promise<Array<{ title: string; publishedAt?: Date | null; deletedOn?: Date | null }>> =>
  dataModel('release')
    .find(
      { title: containsText(releasePrefix), ...filter },
      { title: 1, publishedAt: 1, deletedOn: 1 }
    )
    .lean();

// Every row is seeded here: the tests run shuffled and only read. A field
// given as `undefined` is absent from the document.
beforeAll(async () => {
  creditedReleaseId = await insertRow('release', {
    title: `${prefix}credited`,
    releasedOn: SET_AT,
    coverArt: 'https://cdn.example.com/contract.webp',
    publishedAt: SET_AT,
  });

  for (const artist of artists) {
    const artistId = await insertRow('artist', {
      firstName: 'Contract',
      surname: artist.key,
      slug: `${prefix}${artist.key}`,
      publishedOn: dateFor(artist.published),
      deletedOn: dateFor(artist.deletedOn),
    });
    await insertRow('artistRelease', { artistId, releaseId: creditedReleaseId });
  }

  for (const release of releases) {
    await insertRow('release', {
      title: `${releasePrefix}${release.key}`,
      releasedOn: SET_AT,
      coverArt: 'https://cdn.example.com/contract.webp',
      publishedAt: dateFor(release.published),
      deletedOn: dateFor(release.deletedOn),
    });
  }
});

afterAll(async () => {
  await deleteRows('artistRelease', { releaseId: creditedReleaseId });
  await deleteRows('artist', artistScope);
  await deleteRows('release', { title: { startsWith: prefix } });
});

describe('publicArtist (Docker Mongo contract)', () => {
  it('where matches published artists that are not deleted, however each field is stored', async () => {
    expect(await findArtistKeys(publicArtist.where)).toEqual(keysWhere(artists, isVisible));
  });

  it('matches agrees with where on the rows Prisma hands back', async () => {
    // Prisma hands an absent field back as null, so the predicate sees two
    // storages where the database sees three.
    const all = await rowsMatching.artist(artistScope);

    expect(artistKeys(all.filter(publicArtist.matches))).toEqual(
      await findArtistKeys(publicArtist.where)
    );
  });

  it('where composes with a caller-supplied OR without the two colliding', async () => {
    const withOr = {
      ...publicArtist.where,
      OR: [{ slug: { contains: 'deletedOn=absent' } }, { slug: { contains: 'deletedOn=set' } }],
    };

    expect(await findArtistKeys(withOr)).toEqual(
      keysWhere(
        artists,
        ({ published, deletedOn }) => published === 'set' && deletedOn === 'absent'
      )
    );
  });

  it('filter matches published artists that are not deleted, however each field is stored', async () => {
    expect(artistKeys(await filterArtists(publicArtist.filter))).toEqual(
      keysWhere(artists, isVisible)
    );
  });

  it('matches agrees with filter on the rows lean() hands back, absent fields included', async () => {
    expect(artistKeys((await filterArtists({})).filter(publicArtist.matches))).toEqual(
      artistKeys(await filterArtists(publicArtist.filter))
    );
  });

  it('where nested on a credit as `artist: { is: … }` matches the same artists', async () => {
    const credits = await rowsMatching.artistRelease(
      { releaseId: creditedReleaseId },
      { artist: { is: publicArtist.where } }
    );

    expect(artistKeys(credits.map(({ artist }) => artist))).toEqual(keysWhere(artists, isVisible));
  });
});

describe('listedRelease (Docker Mongo contract)', () => {
  it('where matches published releases that are not deleted, however each field is stored', async () => {
    expect(await findReleaseKeys(listedRelease.where)).toEqual(keysWhere(releases, isVisible));
  });

  it('matches agrees with where on the rows Prisma hands back', async () => {
    // Prisma hands an absent field back as null, so the predicate sees two
    // storages where the database sees three.
    const all = await rowsMatching.release(releaseScope);

    expect(releaseKeys(all.filter(listedRelease.matches))).toEqual(
      await findReleaseKeys(listedRelease.where)
    );
  });

  it('filter matches published releases that are not deleted, however each field is stored', async () => {
    expect(releaseKeys(await filterReleases(listedRelease.filter))).toEqual(
      keysWhere(releases, isVisible)
    );
  });

  it('matches agrees with filter on the rows lean() hands back, absent fields included', async () => {
    expect(releaseKeys((await filterReleases({})).filter(listedRelease.matches))).toEqual(
      releaseKeys(await filterReleases(listedRelease.filter))
    );
  });

  it('where composes with a caller-supplied OR without the two colliding', async () => {
    const withOr = {
      ...listedRelease.where,
      OR: [{ title: { contains: 'deletedOn=absent' } }, { title: { contains: 'deletedOn=set' } }],
    };

    expect(await findReleaseKeys(withOr)).toEqual(
      keysWhere(
        releases,
        ({ published, deletedOn }) => published === 'set' && deletedOn === 'absent'
      )
    );
  });
});
