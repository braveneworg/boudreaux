/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import {
  ARTIST,
  ARTIST_ID,
  artistReads,
  artists,
  bioImages,
  bioLinks,
  useArtistJobFakes,
} from '@/test-utils/artist-job-rows';
import { fakeQuery } from '@/test-utils/fake-data-model';

import { bioLinkFilter } from './_internal/bio-media-filter';
import { ArtistRepository } from './artist-repository';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/mongoose', () => ({ dataModel: vi.fn(), dataConnection: vi.fn() }));

/** The projection the one read of `model` was given. */
const projectionOf = (model: { find: { mock: { calls: unknown[][] } } }): unknown =>
  model.find.mock.calls[0]?.[1];

describe('ArtistRepository job state reads', () => {
  beforeEach(useArtistJobFakes);

  describe('getBioGenerationState', () => {
    it('reads and returns the bioJobToken', async () => {
      artistReads({ bioJobToken: 'tok' });

      const result = await ArtistRepository.getBioGenerationState(ARTIST_ID);

      expect(result).toMatchObject({ bioJobToken: 'tok', bioImages: [], bioLinks: [] });
      expect(artists.findById.mock.calls[0]?.[1]).toMatchObject({ bioJobToken: 1 });
    });

    it('reads the status fields plus ordered images and links', async () => {
      artistReads({ bioStatus: 'succeeded', altBio: 'Alt' });
      const images = fakeQuery([{ _id: ARTIST, url: 'https://cdn/a' }]);
      const links = fakeQuery([{ _id: ARTIST, url: 'https://ref/a', label: 'Ref' }]);
      bioImages.find.mockReturnValueOnce(images);
      bioLinks.find.mockReturnValueOnce(links);

      const result = await ArtistRepository.getBioGenerationState(ARTIST_ID);

      expect(artists.findById.mock.calls[0]?.[0]).toBe(ARTIST_ID);
      expect([result?.bioStatus, result?.altBio]).toEqual(['succeeded', 'Alt']);
      expect([result?.bioImages[0]?.url, result?.bioLinks[0]?.url]).toEqual([
        'https://cdn/a',
        'https://ref/a',
      ]);
      expect([images.chain, links.chain]).toEqual([
        [['sort', { sortOrder: 1 }], ['lean']],
        [['sort', { sortOrder: 1 }], ['lean']],
      ]);
    });

    it('returns null without reading the pool for an artist that does not exist', async () => {
      expect(await ArtistRepository.getBioGenerationState(ARTIST_ID)).toBeNull();
      expect(bioImages.find).not.toHaveBeenCalled();
    });

    it('includes id in the bioImages and bioLinks projections', async () => {
      artistReads({});

      await ArtistRepository.getBioGenerationState(ARTIST_ID);

      expect([projectionOf(bioImages), projectionOf(bioLinks)]).toEqual([
        expect.objectContaining({ _id: 1 }),
        expect.objectContaining({ _id: 1 }),
      ]);
    });

    it('reads origin on the bioImages and bioLinks projections', async () => {
      artistReads({});

      await ArtistRepository.getBioGenerationState(ARTIST_ID);

      expect([projectionOf(bioImages), projectionOf(bioLinks)]).toEqual([
        expect.objectContaining({ origin: 1 }),
        expect.objectContaining({ origin: 1 }),
      ]);
    });

    /**
     * replaceBioContent persists width/height, and BioStatusImage exposes them,
     * but the projection omitted them — so every consumer's `image.width ??
     * fallback` silently took the fallback and the preview dialog always
     * reserved 800x600. Only a projection-level assertion can catch this: the
     * service specs mock this repository, so the missing columns are invisible
     * to them.
     */
    it.each([
      ['the image intrinsics', { width: 1, height: 1 }],
      ['displayOrder', { displayOrder: 1 }],
      ['licenseUrl', { licenseUrl: 1 }],
      ['hasFace', { hasFace: 1 }],
      ['faceScore', { faceScore: 1 }],
    ])('reads %s on the bioImages projection', async (_, fields) => {
      artistReads({});

      await ArtistRepository.getBioGenerationState(ARTIST_ID);

      expect(projectionOf(bioImages)).toMatchObject(fields);
    });

    it('reads bioProgress so the status endpoint can surface it', async () => {
      artistReads({ bioProgress: { stage: 'wikidata', at: '2026-10-03T12:00:00.000Z' } });

      const result = await ArtistRepository.getBioGenerationState(ARTIST_ID);

      expect(result?.bioProgress).toEqual({ stage: 'wikidata', at: '2026-10-03T12:00:00.000Z' });
    });

    it('only reads links that play the reference role', async () => {
      artistReads({});

      await ArtistRepository.getBioGenerationState(ARTIST_ID);

      expect(bioLinks.find.mock.calls[0]?.[0]).toEqual({
        artistId: ARTIST_ID,
        ...bioLinkFilter.reference,
      });
    });
  });

  describe('getImageLinksJobState', () => {
    it('reads the job columns plus slug', async () => {
      artistReads({ slug: 'x', imageLinksAddedCount: 2 });

      const state = await ArtistRepository.getImageLinksJobState(ARTIST_ID);

      expect(state).toEqual({
        slug: 'x',
        imageLinksStatus: null,
        imageLinksError: null,
        imageLinksStartedAt: null,
        imageLinksJobToken: null,
        imageLinksAddedCount: 2,
      });
      expect(artists.findById.mock.calls).toEqual([
        [
          ARTIST_ID,
          {
            slug: 1,
            imageLinksStatus: 1,
            imageLinksError: 1,
            imageLinksStartedAt: 1,
            imageLinksJobToken: 1,
            imageLinksAddedCount: 1,
          },
        ],
      ]);
    });

    it('returns null for an artist that does not exist', async () => {
      expect(await ArtistRepository.getImageLinksJobState(ARTIST_ID)).toBeNull();
    });
  });
});
