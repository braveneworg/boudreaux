/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import {
  ARTIST_ID,
  NOW,
  artists,
  artistWrites,
  conditionalWriteMatches,
  useArtistJobFakes,
} from '@/test-utils/artist-job-rows';
import { fakeQuery, NO_DOCUMENT } from '@/test-utils/fake-data-model';

import { mayBeginRunFilter } from './_internal/async-job-filter';
import { ArtistRepository } from './artist-repository';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/mongoose', () => ({ dataModel: vi.fn(), dataConnection: vi.fn() }));

/** The `$set` of the one artist write made. */
// Safe: an artist write's second argument is its update, and these writes all `$set`.
const setFields = (): unknown => (artistWrites()[0]?.[1] as { $set: unknown } | undefined)?.$set;

describe('ArtistRepository bio job', () => {
  beforeEach(useArtistJobFakes);

  describe('setBioStatus', () => {
    it('updates only the status when no options are given, NOT_FOUND for no artist', async () => {
      const query = conditionalWriteMatches(1);

      await ArtistRepository.setBioStatus(ARTIST_ID, 'processing');

      expect(artistWrites()).toEqual([[{ _id: ARTIST_ID }, { $set: { bioStatus: 'processing' } }]]);
      expect(query.chain).toEqual([['orFail']]);
    });

    it('rejects a write for an artist that is not stored as not found', async () => {
      artists.updateOne.mockReturnValueOnce(fakeQuery(null, NO_DOCUMENT));

      await expect(ArtistRepository.setBioStatus(ARTIST_ID, 'processing')).rejects.toMatchObject({
        name: 'DataError',
        code: 'NOT_FOUND',
      });
    });

    it('writes the error and startedAt when provided, clearing progress for the new pending run', async () => {
      const startedAt = new Date('2026-06-20T00:00:00Z');

      await ArtistRepository.setBioStatus(ARTIST_ID, 'pending', { error: null, startedAt });

      expect(setFields()).toEqual({
        bioStatus: 'pending',
        bioError: null,
        bioStartedAt: startedAt,
        bioProgress: null,
      });
    });

    it('clears bioProgress when marking a run pending (a new run never shows the old stage)', async () => {
      await ArtistRepository.setBioStatus(ARTIST_ID, 'pending');

      expect(setFields()).toEqual({ bioStatus: 'pending', bioProgress: null });
    });

    it('does not touch bioProgress when marking a run processing', async () => {
      await ArtistRepository.setBioStatus(ARTIST_ID, 'processing');

      expect(setFields()).not.toHaveProperty('bioProgress');
    });
  });

  describe('setBioProgress', () => {
    it('writes a progress checkpoint object to the artist', async () => {
      const progress = { stage: 'drafting' as const, at: '2026-07-08T00:00:00.000Z' };

      await ArtistRepository.setBioProgress(ARTIST_ID, progress);

      expect(artistWrites()).toEqual([[{ _id: ARTIST_ID }, { $set: { bioProgress: progress } }]]);
    });

    it('clears the progress to a DB null when given null', async () => {
      await ArtistRepository.setBioProgress(ARTIST_ID, null);

      expect(setFields()).toEqual({ bioProgress: null });
    });
  });

  describe('setBioJobToken', () => {
    it('sets the job token when given a string', async () => {
      await ArtistRepository.setBioJobToken(ARTIST_ID, 'tok');

      expect(artistWrites()).toEqual([[{ _id: ARTIST_ID }, { $set: { bioJobToken: 'tok' } }]]);
    });

    it('clears the job token when given null', async () => {
      await ArtistRepository.setBioJobToken(ARTIST_ID, null);

      expect(setFields()).toEqual({ bioJobToken: null });
    });
  });

  describe('beginBioRun', () => {
    // One conditional write replaces read-then-write: the job begins unless it
    // is `processing` with a fresh start, and the write stamps the start.
    it('claims the run with the runner gate as the filter and stamps the start', async () => {
      expect(await ArtistRepository.beginBioRun(ARTIST_ID, NOW)).toBe(true);

      expect(artistWrites()).toEqual([
        [
          { _id: ARTIST_ID, ...mayBeginRunFilter('bioStatus', 'bioStartedAt', NOW) },
          { $set: { bioStatus: 'processing', bioStartedAt: NOW, bioError: null } },
        ],
      ]);
    });

    it('returns false when another runner already began it', async () => {
      conditionalWriteMatches(0);

      expect(await ArtistRepository.beginBioRun(ARTIST_ID, NOW)).toBe(false);
    });
  });

  describe('claimBioJobToken', () => {
    it('updates only the artist matching id, token, and processing status', async () => {
      await ArtistRepository.claimBioJobToken(ARTIST_ID, 'tok');

      expect(artistWrites()).toEqual([
        [
          { _id: ARTIST_ID, bioJobToken: 'tok', bioStatus: 'processing' },
          { $set: { bioJobToken: null } },
        ],
      ]);
    });

    it('returns true when exactly one artist was claimed', async () => {
      expect(await ArtistRepository.claimBioJobToken(ARTIST_ID, 'tok')).toBe(true);
    });

    it('returns false when no artist matched (already claimed)', async () => {
      conditionalWriteMatches(0);

      expect(await ArtistRepository.claimBioJobToken(ARTIST_ID, 'tok')).toBe(false);
    });
  });
});
