/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { ObjectId } from 'mongodb';

import { sampleSeeder } from '@/test-utils/contract-db/sample-rows';

import { ArtistRepository } from './artist-repository';

// Contract: the admin's artist reads on a real MongoDB. The listing finds
// an artist by every search token, newest first, leaves the soft-deleted
// out unless asked, filters on publication, carries the admin relations and
// whether a display image is chosen; the vocabulary reads every non-deleted
// artist's non-blank value; the id reads answer the name or nothing. The
// listing is scoped by a search token of this run's own, since other files
// seed artists too; `count` has no case here for the same reason, and shares
// the listing's filter. Runs only under `pnpm run test:db`.

const run = randomUUID().replaceAll('-', '');
const prefix = `__contract:${run}:`;
const { seed, removeSeeded } = sampleSeeder(prefix);

const at = (day: number): Date => new Date(Date.UTC(2026, 0, day));

/** An artist this run seeds, its first name carrying the run's token. */
const artist = (name: string, fields: Record<string, unknown> = {}): Promise<string> =>
  seed('artist', { firstName: `${run} ${name}`, featuredArtistId: undefined, ...fields });

const listed = async (
  filters: Parameters<typeof ArtistRepository.findMany>[0]
): Promise<string[]> =>
  (await ArtistRepository.findMany({ search: run, ...filters })).map(({ firstName }) =>
    firstName.replace(`${run} `, '')
  );

let ids: Record<'old' | 'unpublished' | 'deleted' | 'newest', string>;

beforeAll(async () => {
  ids = {
    old: await artist('old', { publishedOn: at(1), createdAt: at(1), genres: `${run}-rock` }),
    unpublished: await artist('unpublished', { createdAt: at(2), genres: '' }),
    deleted: await artist('deleted', { createdAt: at(3), deletedOn: at(4), genres: `${run}-gone` }),
    newest: await artist('newest smith', { publishedOn: at(5), createdAt: at(5) }),
  };
  await seed('artistBioImage', { artistId: ids.newest, displayOrder: 0 });
  await seed('artistBioImage', { artistId: ids.old, displayOrder: null });
  await seed('artistLabel', { artistId: ids.newest });
  await seed('url', { artistId: ids.newest });
  await seed('artistRelease', { artistId: ids.newest, releaseId: await seed('release') });
});

afterAll(removeSeeded);

describe('ArtistRepository admin reads (Docker Mongo contract)', () => {
  it('lists the non-deleted artists newest first, every token matching some name field', async () => {
    expect([
      await listed({}),
      await listed({ search: `${run} smith` }),
      await listed({ skip: 1, take: 1 }),
    ]).toEqual([['newest smith', 'unpublished', 'old'], ['newest smith'], ['unpublished']]);
  });

  it('lists the soft-deleted too when asked, and filters on publication', async () => {
    expect([
      await listed({ deleted: true }),
      await listed({ published: true }),
      await listed({ published: false }),
    ]).toEqual([
      ['newest smith', 'deleted', 'unpublished', 'old'],
      ['newest smith', 'old'],
      ['unpublished'],
    ]);
  });

  it('carries the admin relations and whether a display image is chosen', async () => {
    const rows = await ArtistRepository.findMany({ search: run });
    const [newest] = rows;

    expect({
      chosen: rows.map(({ hasDisplayImage }) => hasDisplayImage),
      relations: [newest?.labels.length, newest?.urls.length, newest?.releases.length],
      release: newest?.releases[0]?.release.id === newest?.releases[0]?.releaseId,
    }).toEqual({ chosen: [true, false, false], relations: [1, 1, 1], release: true });
  });

  it('reads every non-deleted artist’s non-blank vocabulary value', async () => {
    const genres = await ArtistRepository.listVocabularySource('genres');

    expect([
      genres.includes(`${run}-rock`),
      genres.includes(`${run}-gone`),
      genres.includes(''),
    ]).toEqual([true, false, false]);
  });

  it('answers whether an id is an artist’s, and its name, or nothing', async () => {
    const missing = new ObjectId().toHexString();

    expect([
      await ArtistRepository.existsById(ids.old),
      await ArtistRepository.existsById(missing),
      await ArtistRepository.findNameById(ids.old),
      await ArtistRepository.findNameById(missing),
    ]).toEqual([
      true,
      false,
      { id: ids.old, displayName: null, firstName: `${run} old`, surname: 'shape' },
      null,
    ]);
  });
});
