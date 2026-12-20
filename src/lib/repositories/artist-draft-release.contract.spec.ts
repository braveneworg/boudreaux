/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { sampleSeeder } from '@/test-utils/contract-db/sample-rows';

import { ArtistRepository } from './artist-repository';

// Contract: a draft release stays out of the public artist reads on a real
// MongoDB, even one that could be played. Its title finds no artist on the
// artists index, the playlist search or the home search, and the home search
// never lists it under its artist. Runs only under `pnpm run test:db`.

const prefix = `__contract:${randomUUID()}:`;
const stamp = randomUUID().replaceAll('-', '');
const ARTIST_TOKEN = `da${stamp}`;
const DRAFT_TITLE_TOKEN = `dt${stamp}`;
const { seed, removeSeeded } = sampleSeeder(prefix);
const PAST = new Date('2026-01-01T00:00:00.000Z');
const EVERY = 1_000;

const ids = { listed: '', draft: '' };

/** A release credited to `artistId` whose MP3 format holds one track. */
const seedPlayableRelease = async (
  artistId: string,
  title: string,
  publishedAt?: Date
): Promise<string> => {
  const releaseId = await seed('release', { title, ...(publishedAt && { publishedAt }) });
  await seed('artistRelease', { artistId, releaseId, position: 0 });
  const formatId = await seed('releaseDigitalFormat', { releaseId, formatType: 'MP3_320KBPS' });
  await seed('releaseDigitalFormatFile', { formatId, trackNumber: 1 });
  return releaseId;
};

beforeAll(async () => {
  const artistId = await seed('artist', {
    surname: ARTIST_TOKEN,
    slug: `${prefix}artist`,
    publishedOn: PAST,
  });
  ids.listed = await seedPlayableRelease(artistId, `${prefix}listed`, PAST);
  ids.draft = await seedPlayableRelease(artistId, `${prefix}draft ${DRAFT_TITLE_TOKEN}`);
});

afterAll(async () => {
  await removeSeeded();
});

const ours = (matches: Array<{ slug: string }>): string[] =>
  matches.map(({ slug }) => slug).filter((slug) => slug.startsWith(prefix));

describe('a draft release in the public artist reads (Docker Mongo contract)', () => {
  it.each([
    [
      'the artists index',
      (search: string) =>
        ArtistRepository.listListed({ search, sort: 'alpha', skip: 0, take: EVERY }),
    ],
    [
      'the playlist search',
      (search: string) => ArtistRepository.searchPublished({ search, take: EVERY }),
    ],
    [
      'the home search',
      (search: string) => ArtistRepository.searchForHomeNav({ search, take: EVERY }),
    ],
  ])('finds no artist by its title on %s', async (_, read) => {
    expect([ours(await read(ARTIST_TOKEN)), ours(await read(DRAFT_TITLE_TOKEN))]).toEqual([
      [`${prefix}artist`],
      [],
    ]);
  });

  it('is never listed under its artist on the home search, though it can be played', async () => {
    const [match] = await ArtistRepository.searchForHomeNav({ search: ARTIST_TOKEN, take: EVERY });

    expect(match?.releases.map(({ release }) => release.id)).toEqual([ids.listed]);
  });
});
