/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import {
  AT,
  RELEASE_ID,
  answers,
  chainOf,
  creditsStored,
  fakes,
  relationsStored,
  storedRelease,
  useReleaseFakes,
} from '@/test-utils/release-rows';

import { containsText } from './_internal/filter-kit';
import { listedRelease, publicArtist } from './_internal/visibility';
import { ReleaseRepository } from './release-repository';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/mongoose', () => ({ dataModel: vi.fn(), dataConnection: vi.fn() }));

const { release: releases, artistRelease: credits, artist: artists } = fakes;

/** The filter the one release query was given. */
const filterAsked = (): unknown => releases.find.mock.calls[0]?.[0];

/** Have the artist queries answer the artist, then the bands or names that match. */
const artistsFound = (...found: string[][]): void => {
  for (const ids of found) artists.distinct.mockReturnValueOnce(Promise.resolve(ids));
};

describe('ReleaseRepository public listing', () => {
  beforeEach(() => {
    artists.distinct.mockReset();
    useReleaseFakes();
  });

  describe('findPublished', () => {
    const search = 'zine';

    it('pages listed releases newest first through the listing projection', async () => {
      answers(releases.find, [storedRelease()]);
      creditsStored({ _id: 'artist-1', displayName: 'Ada', slug: 'ada', bio: 'never sent' });
      relationsStored();

      expect(await ReleaseRepository.findPublished({ skip: 24 })).toEqual([
        {
          id: RELEASE_ID,
          title: 'Test Album',
          coverArt: 'c.webp',
          releasedOn: AT,
          description: null,
          formats: ['DIGITAL'],
          catalogNumber: null,
          images: [{ src: '1.webp', altText: 'One' }],
          artistReleases: [
            {
              artist: {
                id: 'artist-1',
                firstName: null,
                surname: null,
                displayName: 'Ada',
                slug: 'ada',
                publishedOn: null,
                deletedOn: null,
              },
            },
          ],
          releaseUrls: [{ url: { platform: 'BANDCAMP', url: 'https://example.com' } }],
          digitalFormats: [{ files: [{ s3Key: 'k/1.mp3' }] }],
        },
      ]);
      expect([filterAsked(), chainOf(releases.find)]).toEqual([
        listedRelease.filter,
        // One key: the releasedOn index serves it (check-query-plans).
        [['sort', { releasedOn: -1 }], ['skip', 24], ['limit', 24], ['lean']],
      ]);
    });

    it('searches the release’s text and public artists’ names', async () => {
      artistsFound(['artist-1']);
      answers(credits.distinct, ['a']);
      const text = containsText(search);

      await ReleaseRepository.findPublished({ search });

      expect(artists.distinct.mock.calls).toEqual([
        [
          '_id',
          {
            ...publicArtist.filter,
            $or: [{ firstName: text }, { surname: text }, { displayName: text }],
          },
        ],
      ]);
      expect(filterAsked()).toEqual({
        ...listedRelease.filter,
        $or: [
          { title: text },
          { catalogNumber: text },
          { description: text },
          { _id: { $in: ['a'] } },
        ],
      });
    });

    it('limits to releases the public artist, or a public band of theirs, is credited on', async () => {
      artistsFound(['artist-1'], ['band-1']);
      answers(fakes.artistMember.distinct, ['band-1', 'hidden-band']);
      answers(credits.distinct, ['a']);

      await ReleaseRepository.findPublished({ artist: 'ada' });

      expect({
        artists: artists.distinct.mock.calls,
        bands: fakes.artistMember.distinct.mock.calls,
        credits: credits.distinct.mock.calls,
        filter: filterAsked(),
      }).toEqual({
        artists: [
          ['_id', { slug: 'ada', ...publicArtist.filter }],
          ['_id', { _id: { $in: ['band-1', 'hidden-band'] }, ...publicArtist.filter }],
        ],
        bands: [['artistId', { memberId: { $in: ['artist-1'] } }]],
        credits: [['releaseId', { artistId: { $in: ['artist-1', 'band-1'] } }]],
        filter: { ...listedRelease.filter, _id: { $in: ['a'] } },
      });
    });

    it('composes the artist filter with the search', async () => {
      answers(artists.distinct, []);

      await ReleaseRepository.findPublished({ search, artist: 'ada' });

      expect(filterAsked()).toMatchObject({
        ...listedRelease.filter,
        $or: expect.any(Array),
        _id: { $in: [] },
      });
    });
  });
});
