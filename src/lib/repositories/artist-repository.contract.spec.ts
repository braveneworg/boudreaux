/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import {
  deleteRows,
  findRows,
  insertRow,
  insertRows,
} from '@/test-utils/contract-db/contract-database';

import { ArtistCreditRepository } from './artist-credit-repository';
import { ArtistRepository } from './artist-repository';
import { ReleaseRepository } from './release-repository';

// Contract: the artist page's read returns a release's credits in the stored
// credit order, whatever order the rows were inserted in — the read that the
// 2026-10-03 credit-order work left on Mongo's natural order — and crediting
// one more artist appends after the existing credits. Runs only under
// `pnpm run test:db`. Every row is seeded here (tests run shuffled).

const prefix = `__contract:${randomUUID()}:`;
const artistIds: string[] = [];
let releaseId = '';
let firstInsertedId = '';
let movedToFrontId = '';
let appendedId = '';

const createArtist = async (label: string): Promise<string> => {
  const id = await insertRow('artist', {
    firstName: prefix,
    surname: label,
    slug: `${prefix}${label}`,
    publishedOn: new Date('2026-01-01T00:00:00.000Z'),
  });
  artistIds.push(id);
  return id;
};

beforeAll(async () => {
  firstInsertedId = await createArtist('first-inserted');
  movedToFrontId = await createArtist('moved-to-front');
  appendedId = await createArtist('appended');
  releaseId = await insertRow('release', {
    title: `${prefix}release`,
    releasedOn: new Date('2026-01-01T00:00:00.000Z'),
    publishedAt: new Date('2026-01-01T00:00:00.000Z'),
    coverArt: 'https://cdn.example.com/contract.webp',
  });
  // Inserted first-inserted then moved-to-front; an admin then reorders so
  // moved-to-front is the album artist (positions change, ids do not).
  await insertRows(
    'artistRelease',
    [firstInsertedId, movedToFrontId].map((artistId, position) => ({
      artistId,
      releaseId,
      position,
    }))
  );
  await ReleaseRepository.updateWithCredits(
    releaseId,
    {},
    { artistIds: [movedToFrontId, firstInsertedId] }
  );
  await ArtistCreditRepository.creditOnRelease({ artistId: appendedId, releaseId });
  await ArtistCreditRepository.creditOnRelease({ artistId: appendedId, releaseId });
});

afterAll(async () => {
  await deleteRows('artistRelease', { releaseId });
  await deleteRows('release', { id: releaseId });
  await deleteRows('artist', { id: artistIds });
});

describe('ArtistRepository credit reads (Docker Mongo contract)', () => {
  it('reads the artist page release credits in the stored order, not insertion order', async () => {
    const artist = await ArtistRepository.findPublishedBySlugWithReleases(
      `${prefix}first-inserted`
    );

    const credits = artist?.releases[0]?.release.artistReleases.map(({ artistId }) => artistId);
    expect(credits).toEqual([movedToFrontId, firstInsertedId, appendedId]);
  });

  it('credits one more artist after the existing credits, once', async () => {
    const rows = await findRows('artistRelease', { releaseId, artistId: appendedId }, ['position']);

    expect(rows).toEqual([{ position: 2 }]);
  });
});
