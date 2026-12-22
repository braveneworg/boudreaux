/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { NO_DOCUMENT, fakeModel, fakeQuery, useFakeModels } from '@/test-utils/fake-data-model';

import { mayBeginRunFilter } from './_internal/async-job-filter';
import { VideoRepository } from './video-repository';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/mongoose', () => ({ dataModel: vi.fn(), dataConnection: vi.fn() }));

const VIDEO_ID = 'f'.repeat(24);
const NOW = new Date('2026-10-03T12:00:00.000Z');
const videos = fakeModel();

/** Every write sent, then the calls chained onto each. */
const writesSent = (): unknown[] => [
  videos.updateOne.mock.calls,
  videos.updateOne.mock.results.map(({ value }) => value.chain),
];

/** The one write of these fields to the video, which must exist. */
const writeOf = (fields: object): unknown[] => [
  [[{ _id: VIDEO_ID }, { $set: fields }]],
  [[['orFail']]],
];

describe('VideoRepository enrichment job', () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: NOW });
    useFakeModels({ video: videos });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe('setEnrichmentStatus', () => {
    beforeEach(() => {
      videos.updateOne.mockReturnValue(fakeQuery({ matchedCount: 1 }));
    });

    it('stamps enrichmentStartedAt when flipping to processing', async () => {
      await VideoRepository.setEnrichmentStatus(VIDEO_ID, 'processing');

      expect(writesSent()).toEqual(
        writeOf({ enrichmentStatus: 'processing', enrichmentStartedAt: NOW })
      );
    });

    /**
     * A job is in flight from the moment it goes `pending` — the trigger action
     * writes that, and only later does the service flip to `processing`. If the
     * start time were stamped only on `processing`, every pending job would be
     * in flight with no recorded start, which the staleness rule reads as
     * abandoned. The status chip would jump straight to "Failed".
     */
    it('stamps the start, and clears progress and error, when flipping to pending', async () => {
      await VideoRepository.setEnrichmentStatus(VIDEO_ID, 'pending');

      expect(writesSent()).toEqual(
        writeOf({
          enrichmentStatus: 'pending',
          enrichmentProgress: null,
          enrichmentError: null,
          enrichmentStartedAt: NOW,
        })
      );
    });

    it('stamps enrichedAt when flipping to succeeded', async () => {
      await VideoRepository.setEnrichmentStatus(VIDEO_ID, 'succeeded', { error: null });

      expect(writesSent()).toEqual(
        writeOf({ enrichmentStatus: 'succeeded', enrichmentError: null, enrichedAt: NOW })
      );
    });

    it('writes the provided error when flipping to failed', async () => {
      await VideoRepository.setEnrichmentStatus(VIDEO_ID, 'failed', { error: 'boom' });

      expect(writesSent()).toEqual(
        writeOf({ enrichmentStatus: 'failed', enrichmentError: 'boom' })
      );
    });

    it('is NOT_FOUND when no video has the id', async () => {
      videos.updateOne.mockReturnValueOnce(fakeQuery(null, NO_DOCUMENT));

      await expect(VideoRepository.setEnrichmentStatus(VIDEO_ID, 'failed')).rejects.toMatchObject({
        code: 'NOT_FOUND',
      });
    });
  });

  describe('setEnrichmentJobToken', () => {
    it.each([
      ['stores the per-job token', 'token-1'],
      ['clears the token with null', null],
    ])('%s', async (_case, token) => {
      videos.updateOne.mockReturnValueOnce(fakeQuery({ matchedCount: 1 }));

      await VideoRepository.setEnrichmentJobToken(VIDEO_ID, token);

      expect(writesSent()).toEqual(writeOf({ enrichmentJobToken: token }));
    });
  });

  describe('setEnrichmentProgress', () => {
    it('persists the checkpoint payload', async () => {
      const checkpoint = { stage: 'musicbrainz', at: '2026-07-12T00:00:00.000Z' };
      videos.updateOne.mockReturnValueOnce(fakeQuery({ matchedCount: 1 }));

      await VideoRepository.setEnrichmentProgress(VIDEO_ID, checkpoint);

      expect(writesSent()).toEqual(writeOf({ enrichmentProgress: checkpoint }));
    });
  });

  describe('beginEnrichmentRun', () => {
    it('claims the run with the runner gate as the filter and stamps the start', async () => {
      videos.updateOne.mockResolvedValueOnce({ matchedCount: 1 });

      expect(await VideoRepository.beginEnrichmentRun(VIDEO_ID, NOW)).toBe(true);
      expect(videos.updateOne.mock.calls).toEqual([
        [
          {
            _id: VIDEO_ID,
            ...mayBeginRunFilter('enrichmentStatus', 'enrichmentStartedAt', NOW),
          },
          {
            $set: {
              enrichmentStatus: 'processing',
              enrichmentStartedAt: NOW,
              enrichmentError: null,
            },
          },
        ],
      ]);
    });

    it('returns false when another runner already began it', async () => {
      videos.updateOne.mockResolvedValueOnce({ matchedCount: 0 });

      expect(await VideoRepository.beginEnrichmentRun(VIDEO_ID, NOW)).toBe(false);
    });
  });

  describe('claimEnrichmentJobToken', () => {
    it('claims atomically iff the token matches a processing job', async () => {
      videos.updateOne.mockResolvedValueOnce({ matchedCount: 1 });

      expect(await VideoRepository.claimEnrichmentJobToken(VIDEO_ID, 'token-1')).toBe(true);
      expect(videos.updateOne.mock.calls).toEqual([
        [
          { _id: VIDEO_ID, enrichmentJobToken: 'token-1', enrichmentStatus: 'processing' },
          { $set: { enrichmentJobToken: null } },
        ],
      ]);
    });

    it('returns false when another caller already claimed', async () => {
      videos.updateOne.mockResolvedValueOnce({ matchedCount: 0 });

      expect(await VideoRepository.claimEnrichmentJobToken(VIDEO_ID, 'token-1')).toBe(false);
    });
  });

  describe('getEnrichmentState', () => {
    it('reads only the enrichment lifecycle, unset fields as null', async () => {
      videos.findById.mockReturnValueOnce(fakeQuery({ _id: VIDEO_ID, title: 'A Video' }));

      const state = await VideoRepository.getEnrichmentState(VIDEO_ID);

      const read = {
        enrichmentStatus: null,
        enrichmentError: null,
        enrichmentStartedAt: null,
        enrichmentJobToken: null,
        enrichmentProgress: null,
        enrichedAt: null,
        category: null,
        artist: null,
        title: 'A Video',
        releasedOn: null,
        description: null,
        s3Key: null,
      };
      expect(state).toEqual({ id: VIDEO_ID, ...read });
      expect(videos.findById.mock.calls).toEqual([
        [VIDEO_ID, Object.fromEntries(['_id', ...Object.keys(read)].map((field) => [field, 1]))],
      ]);
    });

    it('is null when the video is missing', async () => {
      videos.findById.mockReturnValueOnce(fakeQuery(null));

      expect(await VideoRepository.getEnrichmentState(VIDEO_ID)).toBeNull();
    });
  });
});
