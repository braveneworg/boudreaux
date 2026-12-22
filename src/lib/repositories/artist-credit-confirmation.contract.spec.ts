/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { deleteRows, insertRow } from '@/test-utils/contract-db/contract-database';

import { ArtistCreditRepository } from './artist-credit-repository';

// Contract: a release's credits as publication sees them (ADR-0015) on a
// real MongoDB. One artist is credited for each way `publishedOn` and
// `deletedOn` can be stored (absent, null, set); one more is never credited.
// A credit awaits confirmation only when never published and not deleted,
// and stays hidden whenever deleted. Runs only under `pnpm run test:db`.

type Storage = 'absent' | 'null' | 'set';

const STORAGES: Storage[] = ['absent', 'null', 'set'];
const SET_AT = new Date('2026-01-01T00:00:00.000Z');

const dateFor = (storage: Storage): Date | null | undefined =>
  storage === 'set' ? SET_AT : storage === 'null' ? null : undefined;

const prefix = `__contract:${randomUUID()}:`;
const keyOf = new Map<string, string>();
let releaseId = '';
let uncreditedId = '';
let chosenImageArtist = '';

const keysOf = (found: Array<{ id: string }>): string[] =>
  found.map(({ id }) => keyOf.get(id) ?? id).sort();

const AWAITING = [
  'publishedOn=absent deletedOn=absent',
  'publishedOn=absent deletedOn=null',
  'publishedOn=null deletedOn=absent',
  'publishedOn=null deletedOn=null',
];

const STAYING_HIDDEN = [
  'publishedOn=absent deletedOn=set',
  'publishedOn=null deletedOn=set',
  'publishedOn=set deletedOn=set',
];

// Every row is seeded here: the tests run shuffled and only read. A field
// given as `undefined` is absent from the document.
beforeAll(async () => {
  releaseId = await insertRow('release', {
    title: `${prefix}release`,
    releasedOn: SET_AT,
    coverArt: 'https://cdn.example.com/contract.webp',
  });
  for (const published of STORAGES) {
    for (const deleted of STORAGES) {
      const key = `publishedOn=${published} deletedOn=${deleted}`;
      const artistId = await insertRow('artist', {
        firstName: 'Contract',
        surname: key,
        slug: `${prefix}${key}`,
        publishedOn: dateFor(published),
        deletedOn: dateFor(deleted),
      });
      keyOf.set(artistId, key);
      await insertRow('artistRelease', { artistId, releaseId });
    }
  }
  uncreditedId = await insertRow('artist', {
    firstName: 'Contract',
    surname: 'uncredited',
    slug: `${prefix}uncredited`,
  });
  keyOf.set(uncreditedId, 'uncredited');
  chosenImageArtist = [...keyOf].find(([, key]) => key === AWAITING[0])?.[0] ?? '';
  await insertRow('artistBioImage', {
    artistId: chosenImageArtist,
    url: `${prefix}chosen.webp`,
    alt: 'On stage',
    displayOrder: 0,
  });
  await insertRow('artistBioImage', { artistId: chosenImageArtist, url: `${prefix}pool.webp` });
});

afterAll(async () => {
  const artistIds = [...keyOf.keys()];
  await deleteRows('artistBioImage', { artistId: artistIds });
  await deleteRows('artistRelease', { releaseId });
  await deleteRows('artist', { id: artistIds });
  await deleteRows('release', { id: releaseId });
});

describe('ArtistCreditRepository confirmation reads (Docker Mongo contract)', () => {
  it('a release’s credits await confirmation when never published and not deleted', async () => {
    expect(keysOf(await ArtistCreditRepository.findAwaitingConfirmation(releaseId))).toEqual(
      AWAITING
    );
  });

  it('a release’s credits stay hidden when deleted, whatever publishedOn says', async () => {
    expect(keysOf(await ArtistCreditRepository.findThatStayHidden(releaseId))).toEqual(
      STAYING_HIDDEN
    );
  });

  it('counts only the chosen bio images of a credit awaiting confirmation', async () => {
    const found = await ArtistCreditRepository.findAwaitingConfirmation(releaseId);

    expect(
      found.map(({ id, displayImageCount }) => [keyOf.get(id), displayImageCount]).sort()
    ).toEqual(AWAITING.map((key) => [key, key === AWAITING[0] ? 1 : 0]));
  });

  it('the given artists, credited or not, pass the same gates', async () => {
    const given = [...keyOf.keys()];

    expect({
      awaiting: keysOf(await ArtistCreditRepository.findAwaitingConfirmationAmong(given)),
      stayHidden: keysOf(await ArtistCreditRepository.findThatStayHiddenAmong(given)),
    }).toEqual({ awaiting: [...AWAITING, 'uncredited'], stayHidden: STAYING_HIDDEN });
  });
});
