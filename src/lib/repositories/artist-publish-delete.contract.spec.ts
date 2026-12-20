/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import {
  deleteRows,
  findRows,
  insertRow,
  insertRows,
  readRow,
} from '@/test-utils/contract-db/contract-database';

import { ArtistCreditRepository } from './artist-credit-repository';
import { ArtistRepository } from './artist-repository';

// Contract: on a real MongoDB, an artist's publisher is recorded only on the
// write that first publishes it; the album-artist read finds the releases
// an artist is first credit on; and a hard delete leaves the remaining
// credits of each release numbered 0..n-1. Runs only under `pnpm run test:db`.

const prefix = `__contract:${randomUUID()}:`;
const NOW = new Date('2026-10-04T12:00:00.000Z');
const EARLIER = new Date('2026-01-01T00:00:00.000Z');

const artist = { unpublished: '', published: '', lead: '', middle: '', tail: '' };
const release = { three: '', middleLeads: '' };
const read: Record<'ledByMiddle' | 'ledByTail', Array<{ id: string; title: string }>> = {
  ledByMiddle: [],
  ledByTail: [],
};

const createArtist = (
  label: string,
  published?: { publishedOn: Date; publishedBy: string }
): Promise<string> =>
  insertRow('artist', {
    firstName: prefix,
    surname: label,
    slug: `${prefix}${label}`,
    ...published,
  });

const createCreditedRelease = async (label: string, credited: string[]): Promise<string> => {
  const id = await insertRow('release', {
    title: `${prefix}${label}`,
    releasedOn: EARLIER,
    coverArt: 'https://cdn.example.com/contract.webp',
  });
  await insertRows(
    'artistRelease',
    credited.map((artistId, position) => ({ artistId, releaseId: id, position }))
  );
  return id;
};

const publisherOf = (id: string) => readRow('artist', id, ['publishedOn', 'publishedBy']);

// Every row is seeded, and every write is run, here: the tests run shuffled
// and only read.
beforeAll(async () => {
  artist.unpublished = await createArtist('unpublished');
  artist.published = await createArtist('published', {
    publishedOn: EARLIER,
    publishedBy: 'earlier-admin',
  });
  artist.lead = await createArtist('lead');
  artist.middle = await createArtist('middle');
  artist.tail = await createArtist('tail');
  release.three = await createCreditedRelease('three', [artist.lead, artist.middle, artist.tail]);
  release.middleLeads = await createCreditedRelease('middle-leads', [artist.middle]);

  await ArtistRepository.update(
    artist.unpublished,
    { publishedOn: NOW },
    { publishedBy: 'admin-1' }
  );
  await ArtistRepository.update(artist.published, { publishedOn: NOW }, { publishedBy: 'admin-1' });
  read.ledByMiddle = await ArtistCreditRepository.findReleasesLedBy(artist.middle);
  read.ledByTail = await ArtistCreditRepository.findReleasesLedBy(artist.tail);
  await ArtistRepository.delete(artist.middle);
});

afterAll(async () => {
  const releaseIds = Object.values(release);
  await deleteRows('artistRelease', { releaseId: releaseIds });
  await deleteRows('release', { id: releaseIds });
  await deleteRows('artist', { slug: { startsWith: prefix } });
});

describe('artist publish and delete (Docker Mongo contract)', () => {
  it('records the admin on the write that first publishes the artist', async () => {
    expect(await publisherOf(artist.unpublished)).toEqual({
      publishedOn: NOW,
      publishedBy: 'admin-1',
    });
  });

  it('keeps the first publisher when a public artist is saved again', async () => {
    expect((await publisherOf(artist.published)).publishedBy).toBe('earlier-admin');
  });

  it('finds the releases an artist is first credit on, and only those', () => {
    expect({ middle: read.ledByMiddle, tail: read.ledByTail }).toEqual({
      middle: [{ id: release.middleLeads, title: `${prefix}middle-leads` }],
      tail: [],
    });
  });

  it("renumbers a release's remaining credits 0..n-1 after a hard delete", async () => {
    const rows = await findRows(
      'artistRelease',
      { releaseId: release.three },
      ['artistId', 'position'],
      'position'
    );

    expect(rows).toEqual([
      { artistId: artist.lead, position: 0 },
      { artistId: artist.tail, position: 1 },
    ]);
  });
});
