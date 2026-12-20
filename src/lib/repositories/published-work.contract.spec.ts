/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import type { PublishedWorkCreditedTo } from '@/lib/utils/credit-confirmation';
import { deleteRows, insertRow, insertRows } from '@/test-utils/contract-db/contract-database';

import { ArtistCreditRepository } from './artist-credit-repository';

// Contract: on a real MongoDB, the published work listed before hiding an
// artist marks the releases the artist leads (its first credit in stored
// order) as left without a byline, and only those. Runs only under
// `pnpm run test:db`.

const prefix = `__contract:${randomUUID()}:`;
const PUBLISHED = new Date('2026-01-01T00:00:00.000Z');

const release = { led: '', guest: '' };
let artistId = '';
let work: PublishedWorkCreditedTo = { releases: [], tourDates: [] };

const createArtist = (label: string): Promise<string> =>
  insertRow('artist', {
    firstName: prefix,
    surname: label,
    slug: `${prefix}${label}`,
    publishedOn: PUBLISHED,
  });

const createRelease = async (label: string, credited: string[]): Promise<string> => {
  const id = await insertRow('release', {
    title: `${prefix}${label}`,
    releasedOn: PUBLISHED,
    coverArt: 'https://cdn.example.com/contract.webp',
    publishedAt: PUBLISHED,
  });
  await insertRows(
    'artistRelease',
    credited.map((credited, position) => ({ artistId: credited, releaseId: id, position }))
  );
  return id;
};

// Every row is seeded, and the read is run, here: the tests run shuffled.
beforeAll(async () => {
  artistId = await createArtist('hidden-next');
  const other = await createArtist('other');
  release.led = await createRelease('led', [artistId, other]);
  release.guest = await createRelease('guest', [other, artistId]);
  work = await ArtistCreditRepository.findPublishedWorkCreditedTo(artistId);
});

afterAll(async () => {
  const releaseIds = Object.values(release);
  await deleteRows('artistRelease', { releaseId: releaseIds });
  await deleteRows('release', { id: releaseIds });
  await deleteRows('artist', { slug: { startsWith: prefix } });
});

describe('published work before hiding an artist (Docker Mongo contract)', () => {
  it('marks the release the artist leads, and not the one it is a guest on', () => {
    const marks = Object.fromEntries(
      work.releases.map(({ id, leavesNoByline }) => [id, leavesNoByline])
    );

    expect(marks).toEqual({ [release.led]: true, [release.guest]: false });
  });
});
