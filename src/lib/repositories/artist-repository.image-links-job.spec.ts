/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import {
  ARTIST_ID,
  NOW,
  artistWrites,
  conditionalWriteMatches,
  useArtistJobFakes,
} from '@/test-utils/artist-job-rows';

import { mayBeginRunFilter } from './_internal/async-job-filter';
import { ArtistRepository } from './artist-repository';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/mongoose', () => ({ dataModel: vi.fn(), dataConnection: vi.fn() }));

describe('ArtistRepository image-links job', () => {
  beforeEach(useArtistJobFakes);

  it('setImageLinksStatus writes the status and only the provided fields, NOT_FOUND for no artist', async () => {
    const query = conditionalWriteMatches(1);

    await ArtistRepository.setImageLinksStatus(ARTIST_ID, 'processing');

    expect(artistWrites()).toEqual([
      [{ _id: ARTIST_ID }, { $set: { imageLinksStatus: 'processing' } }],
    ]);
    expect(query.chain).toEqual([['orFail']]);
  });

  it('setImageLinksStatus writes error, startedAt and addedCount when provided', async () => {
    const startedAt = new Date('2026-09-25T00:00:00Z');

    await ArtistRepository.setImageLinksStatus(ARTIST_ID, 'succeeded', {
      error: null,
      startedAt,
      addedCount: 4,
    });

    expect(artistWrites()).toEqual([
      [
        { _id: ARTIST_ID },
        {
          $set: {
            imageLinksStatus: 'succeeded',
            imageLinksError: null,
            imageLinksStartedAt: startedAt,
            imageLinksAddedCount: 4,
          },
        },
      ],
    ]);
  });

  it('setImageLinksStatus clears the previous addedCount when a run is marked pending', async () => {
    await ArtistRepository.setImageLinksStatus(ARTIST_ID, 'pending');

    expect(artistWrites()).toEqual([
      [{ _id: ARTIST_ID }, { $set: { imageLinksStatus: 'pending', imageLinksAddedCount: null } }],
    ]);
  });

  it('setImageLinksStatus keeps a given addedCount on a pending run', async () => {
    await ArtistRepository.setImageLinksStatus(ARTIST_ID, 'pending', { addedCount: 2 });

    expect(artistWrites()).toEqual([
      [{ _id: ARTIST_ID }, { $set: { imageLinksStatus: 'pending', imageLinksAddedCount: 2 } }],
    ]);
  });

  it('setImageLinksJobToken sets and clears the token', async () => {
    await ArtistRepository.setImageLinksJobToken(ARTIST_ID, 'tok');
    await ArtistRepository.setImageLinksJobToken(ARTIST_ID, null);

    expect(artistWrites()).toEqual([
      [{ _id: ARTIST_ID }, { $set: { imageLinksJobToken: 'tok' } }],
      [{ _id: ARTIST_ID }, { $set: { imageLinksJobToken: null } }],
    ]);
  });

  it('claimImageLinksJobToken claims only the processing artist with a matching token', async () => {
    const claimed = await ArtistRepository.claimImageLinksJobToken(ARTIST_ID, 'tok');

    expect(claimed).toBe(true);
    expect(artistWrites()).toEqual([
      [
        { _id: ARTIST_ID, imageLinksJobToken: 'tok', imageLinksStatus: 'processing' },
        { $set: { imageLinksJobToken: null } },
      ],
    ]);
  });

  it('claimImageLinksJobToken returns false when nothing matched', async () => {
    conditionalWriteMatches(0);

    expect(await ArtistRepository.claimImageLinksJobToken(ARTIST_ID, 'tok')).toBe(false);
  });

  describe('beginImageLinksRun', () => {
    it('claims the run with the runner gate as the filter and stamps the start', async () => {
      expect(await ArtistRepository.beginImageLinksRun(ARTIST_ID, NOW)).toBe(true);

      expect(artistWrites()).toEqual([
        [
          { _id: ARTIST_ID, ...mayBeginRunFilter('imageLinksStatus', 'imageLinksStartedAt', NOW) },
          {
            $set: {
              imageLinksStatus: 'processing',
              imageLinksStartedAt: NOW,
              imageLinksError: null,
            },
          },
        ],
      ]);
    });

    it('returns false when another runner already began it', async () => {
      conditionalWriteMatches(0);

      expect(await ArtistRepository.beginImageLinksRun(ARTIST_ID, NOW)).toBe(false);
    });
  });
});
