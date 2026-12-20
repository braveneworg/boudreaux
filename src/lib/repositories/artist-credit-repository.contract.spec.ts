/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import type { Release } from '@/lib/types/domain/release';
import { deleteRows, insertRow } from '@/test-utils/contract-db/contract-database';

import { ReleaseRepository } from './release-repository';

// Contract: `ArtistRelease.position` on a real MongoDB. A credit row written
// before the field existed has no `position` at all; every read of one must
// still work and must still return its insertion order. Runs only under
// `pnpm run test:db`.

const prefix = `__contract:${randomUUID()}:`;
let legacyReleaseId = '';
let stampedReleaseId = '';
const artistIds: string[] = [];

const createArtist = async (label: string): Promise<string> => {
  const id = await insertRow('artist', {
    firstName: prefix,
    surname: label,
    slug: `${prefix}${label}`,
  });
  artistIds.push(id);
  return id;
};

const createRelease = (label: string): Promise<string> =>
  insertRow('release', {
    title: `${prefix}${label}`,
    releasedOn: new Date('2026-01-01T00:00:00.000Z'),
    coverArt: 'https://cdn.example.com/contract.webp',
  });

/** The release's credits as its own read returns them. */
const creditsOf = async (releaseId: string): Promise<Release['artistReleases']> =>
  (await ReleaseRepository.findById(releaseId))?.artistReleases ?? [];

const surnamesOf = async (releaseId: string): Promise<string[]> =>
  (await creditsOf(releaseId)).map(({ artist }) => artist.surname);

// Every row is seeded here (tests run shuffled): a legacy release whose
// credits were written the way the pre-position code wrote them — one insert
// each, in order, no `position` field — and a stamped release whose positions
// reverse its insertion order.
beforeAll(async () => {
  legacyReleaseId = await createRelease('legacy');
  for (const label of ['first', 'second', 'third']) {
    const artistId = await createArtist(`legacy-${label}`);
    await insertRow('artistRelease', {
      artistId,
      releaseId: legacyReleaseId,
      position: undefined,
    });
  }
  stampedReleaseId = await createRelease('stamped');
  for (const [label, position] of [
    ['first', 2],
    ['second', 1],
    ['third', 0],
  ] as const) {
    const artistId = await createArtist(`stamped-${label}`);
    await insertRow('artistRelease', { artistId, releaseId: stampedReleaseId, position });
  }
});

afterAll(async () => {
  await deleteRows('artistRelease', { releaseId: [legacyReleaseId, stampedReleaseId] });
  await deleteRows('release', { id: [legacyReleaseId, stampedReleaseId] });
  await deleteRows('artist', { id: artistIds });
});

describe('ArtistRelease.position (Docker Mongo contract)', () => {
  it('reads a row with no position field as 0 instead of failing', async () => {
    const rows = await creditsOf(legacyReleaseId);

    expect(rows.map(({ position }) => position)).toEqual([0, 0, 0]);
  });

  it('orders rows without a position by id, which is the order they were written in', async () => {
    expect(await surnamesOf(legacyReleaseId)).toEqual([
      'legacy-first',
      'legacy-second',
      'legacy-third',
    ]);
  });

  it('orders by position once positions are stamped, whatever the insertion order', async () => {
    expect(await surnamesOf(stampedReleaseId)).toEqual([
      'stamped-third',
      'stamped-second',
      'stamped-first',
    ]);
  });
});
