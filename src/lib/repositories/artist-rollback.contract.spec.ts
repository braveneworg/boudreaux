/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { countRows } from '@/test-utils/contract-db/contract-database';
import { itUndoesEach, type RollbackCase } from '@/test-utils/contract-db/failing-write';
import { sampleSeeder } from '@/test-utils/contract-db/sample-rows';

import { ArtistRepository } from './artist-repository';

// Contract: an artist write that fails at a late step leaves every row as it
// was, on a real MongoDB. Each case stores its own rows. Runs only under
// `pnpm run test:db`.

const prefix = `__contract:${randomUUID()}:`;
const { seed, removeSeeded } = sampleSeeder(prefix);

const NOW = new Date('2026-12-20T12:00:00.000Z');

const CASES: RollbackCase[] = [
  {
    name: 'a publish that fails after naming its publisher',
    prepare: async () => {
      const id = await seed('artist');
      return {
        step: { model: 'artist', operation: 'update' },
        places: [{ model: 'artist', match: { id } }],
        write: () => ArtistRepository.update(id, { publishedOn: NOW }, { publishedBy: 'admin-1' }),
      };
    },
  },
  {
    name: 'a hard delete that fails at the artist itself',
    prepare: async () => {
      const artistId = await seed('artist');
      const releaseId = await seed('release');
      await seed('artistRelease', { releaseId, artistId, position: 0 });
      await seed('artistRelease', { releaseId, artistId: await seed('artist'), position: 1 });
      await seed('artistMember', { artistId });
      await seed('artistMember', { memberId: artistId });
      await seed('artistLabel', { artistId });
      await seed('artistFeaturedArtist', { artistId });
      await seed('artistUrl', { artistId });
      await seed('artistBioImage', { artistId });
      await seed('artistBioLink', { artistId });
      await seed('videoArtist', { artistId });
      await seed('url', { artistId });
      return {
        step: { model: 'artist', operation: 'delete' },
        places: [
          { model: 'artist', match: { id: artistId } },
          { model: 'artistRelease', match: { releaseId } },
          { model: 'artistMember', match: { artistId } },
          { model: 'artistMember', match: { memberId: artistId } },
          { model: 'artistLabel', match: { artistId } },
          { model: 'artistFeaturedArtist', match: { artistId } },
          { model: 'artistUrl', match: { artistId } },
          { model: 'artistBioImage', match: { artistId } },
          { model: 'artistBioLink', match: { artistId } },
          { model: 'videoArtist', match: { artistId } },
          { model: 'url', match: { artistId } },
        ],
        write: () => ArtistRepository.delete(artistId),
      };
    },
  },
  {
    name: 'a bio regeneration that fails at the genres, its last step',
    prepare: async () => {
      const artistId = await seed('artist', { bio: '<p>before</p>' });
      await seed('artistBioImage', { artistId, origin: 'generated' });
      await seed('artistBioLink', { artistId, origin: 'generated' });
      return {
        step: { model: 'artist', operation: 'updateMany' },
        places: [
          { model: 'artist', match: { id: artistId } },
          { model: 'artistBioImage', match: { artistId } },
          { model: 'artistBioLink', match: { artistId } },
        ],
        write: () =>
          ArtistRepository.replaceBioContent(artistId, {
            shortBio: '<p>short</p>',
            bio: '<p>after</p>',
            altBio: '<p>alt</p>',
            genres: 'punk',
            bioModel: 'fake/deterministic',
            images: [],
            links: [{ label: 'new', url: `${prefix}new`, kind: null, sortOrder: 0 }],
          }),
      };
    },
  },
];

afterAll(removeSeeded);

describe('an artist write that fails part-way (Docker Mongo contract)', () => {
  itUndoesEach(CASES);

  // Nothing in the app writes a `ReleaseUrl` today. A delete that met one
  // would already have removed the artist's credits and bio rows.
  it('undoes a hard delete that a release link to one of its urls refuses', async () => {
    const artistId = await seed('artist');
    const bioLinkId = await seed('artistBioLink', { artistId });
    const urlId = await seed('url', { artistId });
    await seed('releaseUrl', { urlId });

    await expect(ArtistRepository.delete(artistId)).rejects.toMatchObject({ code: 'VALIDATION' });

    const stored = [
      await countRows('artist', { id: artistId }),
      await countRows('artistBioLink', { id: bioLinkId }),
      await countRows('url', { id: urlId }),
    ];
    expect(stored).toEqual([1, 1, 1]);
  });
});
