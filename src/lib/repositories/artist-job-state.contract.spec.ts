/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { ObjectId } from 'mongodb';

import type { BioProgress } from '@/lib/validation/bio-generation-schema';
import { deleteRows } from '@/test-utils/contract-db/contract-database';
import { sampleSeeder } from '@/test-utils/contract-db/sample-rows';

import { ArtistRepository } from './artist-repository';

// Contract: an artist's two async jobs — bio generation and images from
// links — on a real MongoDB. A status write touches only the fields given
// and clears the last run's leftovers on `pending`; a token is claimed once,
// and only by its holder while the job is processing; the state reads carry
// the pool in order and only the reference links. Each case has an artist
// of its own. Runs only under `pnpm run test:db`.

const prefix = `__contract:${randomUUID()}:`;
const { seed, removeSeeded } = sampleSeeder(prefix);
const artists: string[] = [];
const START = new Date('2026-10-03T12:00:00.000Z');
const PROGRESS: BioProgress = { stage: 'wikidata', at: '2026-10-03T12:01:00.000Z' };

const artistOfItsOwn = async (fields: Record<string, unknown> = {}): Promise<string> => {
  const artistId = await seed('artist', {
    featuredArtistId: undefined,
    imageLinksAddedCount: undefined,
    ...fields,
  });
  artists.push(artistId);
  return artistId;
};

const bioJob = async (artistId: string): Promise<unknown[]> => {
  const state = await ArtistRepository.getBioGenerationState(artistId);
  return [state?.bioStatus, state?.bioError, state?.bioStartedAt, state?.bioProgress];
};

const linksJob = async (artistId: string): Promise<unknown[]> => {
  const state = await ArtistRepository.getImageLinksJobState(artistId);
  return [
    state?.imageLinksStatus,
    state?.imageLinksError,
    state?.imageLinksStartedAt,
    state?.imageLinksAddedCount,
  ];
};

afterAll(async () => {
  await deleteRows('artistBioImage', { artistId: artists });
  await deleteRows('artistBioLink', { artistId: artists });
  await removeSeeded();
});

describe('ArtistRepository job state (Docker Mongo contract)', () => {
  it('writes only the bio fields given, and clears the progress on pending', async () => {
    const artistId = await artistOfItsOwn({ bioError: 'old', bioProgress: PROGRESS });

    await ArtistRepository.setBioStatus(artistId, 'failed', { startedAt: START });
    const failed = await bioJob(artistId);
    await ArtistRepository.setBioStatus(artistId, 'pending', { error: null });

    expect([failed, await bioJob(artistId)]).toEqual([
      ['failed', 'old', START, PROGRESS],
      ['pending', null, START, null],
    ]);
  });

  it('writes and clears the bio progress', async () => {
    const artistId = await artistOfItsOwn();

    await ArtistRepository.setBioProgress(artistId, PROGRESS);
    const written = (await bioJob(artistId))[3];
    await ArtistRepository.setBioProgress(artistId, null);

    expect([written, (await bioJob(artistId))[3]]).toEqual([PROGRESS, null]);
  });

  it('writes only the image-links fields given, and clears the count on pending', async () => {
    const artistId = await artistOfItsOwn({ imageLinksAddedCount: 4, imageLinksError: 'old' });

    await ArtistRepository.setImageLinksStatus(artistId, 'succeeded', { startedAt: START });
    const succeeded = await linksJob(artistId);
    await ArtistRepository.setImageLinksStatus(artistId, 'pending');
    const pending = await linksJob(artistId);
    await ArtistRepository.setImageLinksStatus(artistId, 'pending', { addedCount: 2, error: null });

    expect([succeeded, pending, await linksJob(artistId)]).toEqual([
      ['succeeded', 'old', START, 4],
      ['pending', 'old', START, null],
      ['pending', null, START, 2],
    ]);
  });

  it.each([
    [
      'bio',
      (id: string, token: string | null) => ArtistRepository.setBioJobToken(id, token),
      (id: string, token: string) => ArtistRepository.claimBioJobToken(id, token),
      'bioStatus',
    ],
    [
      'image-links',
      (id: string, token: string | null) => ArtistRepository.setImageLinksJobToken(id, token),
      (id: string, token: string) => ArtistRepository.claimImageLinksJobToken(id, token),
      'imageLinksStatus',
    ],
  ])(
    'claims the %s token once, and only its holder while processing',
    async (_, set, claim, status) => {
      const processing = await artistOfItsOwn({ [status]: 'processing' });
      const succeeded = await artistOfItsOwn({ [status]: 'succeeded' });
      await set(processing, 'token');
      await set(succeeded, 'token');

      expect([
        await claim(processing, 'other'),
        await claim(succeeded, 'token'),
        await claim(processing, 'token'),
        await claim(processing, 'token'),
      ]).toEqual([false, false, true, false]);
    }
  );

  it('begins an image-links run for exactly one of two racing runners, and not over a fresh run', async () => {
    const artistId = await artistOfItsOwn({ imageLinksStatus: 'pending' });
    const fresh = await artistOfItsOwn({
      imageLinksStatus: 'processing',
      imageLinksStartedAt: new Date(),
    });

    const began = await Promise.all([
      ArtistRepository.beginImageLinksRun(artistId, new Date()),
      ArtistRepository.beginImageLinksRun(artistId, new Date()),
    ]);

    expect([began.sort(), await ArtistRepository.beginImageLinksRun(fresh, new Date())]).toEqual([
      [false, true],
      false,
    ]);
  });

  it('reads the bio state with the pool in order and only the reference links', async () => {
    const artistId = await artistOfItsOwn({ shortBio: 'Short', bioStatus: 'succeeded' });
    await seed('artistBioImage', { artistId, url: `${prefix}late`, sortOrder: 2, alt: 'B' });
    await seed('artistBioImage', {
      artistId,
      url: `${prefix}early`,
      sortOrder: 1,
      displayOrder: 0,
    });
    await seed('artistBioLink', { artistId, url: `${prefix}ref-2`, sortOrder: 2, reference: null });
    await seed('artistBioLink', { artistId, url: `${prefix}ref-1`, sortOrder: 1 });
    await seed('artistBioLink', {
      artistId,
      url: `${prefix}image-only`,
      sortOrder: 0,
      reference: false,
    });

    const state = await ArtistRepository.getBioGenerationState(artistId);

    expect({
      job: [state?.bioStatus, state?.shortBio],
      images: state?.bioImages.map(({ url, width, faceScore, alt, displayOrder }) => [
        url,
        width,
        faceScore,
        alt,
        displayOrder,
      ]),
      imageKeys: Object.keys(state?.bioImages[0] ?? {}).sort(),
      links: state?.bioLinks.map(({ url }) => url),
      linkKeys: Object.keys(state?.bioLinks[0] ?? {}).sort(),
    }).toEqual({
      job: ['succeeded', 'Short'],
      images: [
        [`${prefix}early`, 10, 99, null, 0],
        [`${prefix}late`, 10, 99, 'B', null],
      ],
      imageKeys: [
        'alt',
        'attribution',
        'displayOrder',
        'faceScore',
        'hasFace',
        'height',
        'id',
        'isPrimary',
        'kind',
        'license',
        'licenseUrl',
        'origin',
        'originalUrl',
        'sourceUrl',
        'thumbnailUrl',
        'title',
        'url',
        'width',
      ],
      links: [`${prefix}ref-1`, `${prefix}ref-2`],
      linkKeys: ['id', 'kind', 'label', 'origin', 'url'],
    });
  });

  it('reads the image-links state with the slug, and null for both states of no artist', async () => {
    const artistId = await artistOfItsOwn({ slug: `${prefix}links`, imageLinksAddedCount: 1 });
    const missing = new ObjectId().toHexString();

    expect([
      await ArtistRepository.getImageLinksJobState(artistId),
      await ArtistRepository.getImageLinksJobState(missing),
      await ArtistRepository.getBioGenerationState(missing),
    ]).toEqual([
      {
        slug: `${prefix}links`,
        imageLinksStatus: null,
        imageLinksError: null,
        imageLinksStartedAt: null,
        imageLinksJobToken: null,
        imageLinksAddedCount: 1,
      },
      null,
      null,
    ]);
  });

  it('rejects a job write to an artist that does not exist', async () => {
    const missing = new ObjectId().toHexString();

    await expect(ArtistRepository.setBioStatus(missing, 'pending')).rejects.toThrow();
    await expect(ArtistRepository.setBioProgress(missing, null)).rejects.toThrow();
    await expect(ArtistRepository.setBioJobToken(missing, 't')).rejects.toThrow();
    await expect(ArtistRepository.setImageLinksStatus(missing, 'pending')).rejects.toThrow();
    await expect(ArtistRepository.setImageLinksJobToken(missing, 't')).rejects.toThrow();
  });
});
