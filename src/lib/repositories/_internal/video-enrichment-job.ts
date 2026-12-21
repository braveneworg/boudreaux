/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A video's enrichment job as the video repository exposes it: the status,
 * progress and token writes, the one-winner begin and claim, and the state
 * the status endpoint polls.
 */

import { dataModel } from '@/lib/mongoose';
import type { Video } from '@/lib/types/domain/video';
import type { VideoEnrichmentState } from '@/lib/types/domain/video-enrichment';
import type { AsyncJobStatus } from '@/utils/async-job-lifecycle';

import { mayBeginRunFilter } from './async-job-where';
import { runQuery } from './map-mongo-error';
import { projectionOf, toPartialRow } from './stored-rows';

const STATE_FIELDS = [
  'id',
  'enrichmentStatus',
  'enrichmentError',
  'enrichmentStartedAt',
  'enrichmentJobToken',
  'enrichmentProgress',
  'enrichedAt',
  'category',
  'artist',
  'title',
  'releasedOn',
  'description',
  's3Key',
] as const;

/** The job's own fields; the progress is any JSON its writer validated. */
type JobFields = Partial<
  Pick<
    Video,
    | 'enrichmentStatus'
    | 'enrichmentError'
    | 'enrichmentStartedAt'
    | 'enrichmentJobToken'
    | 'enrichedAt'
  >
> & { enrichmentProgress?: unknown };

/** Write `fields` to the video; NOT_FOUND when there is no such video. */
const setOnVideo = async (videoId: string, fields: JobFields): Promise<void> => {
  await runQuery(async () => {
    await dataModel('video').updateOne({ _id: videoId }, { $set: fields }).orFail();
  });
};

/** One conditional write; true iff this caller's write matched the video. */
const setIfMatched = async (filter: object, fields: JobFields): Promise<boolean> =>
  runQuery(async () => {
    const { matchedCount } = await dataModel('video').updateOne(filter, { $set: fields });
    return matchedCount === 1;
  });

export const videoEnrichmentJob = {
  /**
   * Update the async enrichment lifecycle fields. `error` is only written when
   * explicitly provided. Flipping to `pending` clears the previous run's
   * progress AND error (a fresh trigger must never surface stale state);
   * `succeeded` stamps `enrichedAt`.
   *
   * Both in-flight states stamp `enrichmentStartedAt`, because the staleness
   * rule treats an in-flight job with no recorded start as abandoned. A job is
   * in flight from `pending` — the trigger action writes that, and the service
   * only later flips to `processing` — so stamping on `processing` alone would
   * leave every pending job looking abandoned.
   */
  setEnrichmentStatus: async (
    videoId: string,
    status: AsyncJobStatus,
    opts: { error?: string | null } = {}
  ): Promise<void> =>
    setOnVideo(videoId, {
      enrichmentStatus: status,
      ...(opts.error !== undefined ? { enrichmentError: opts.error } : {}),
      ...(status === 'pending' ? { enrichmentProgress: null, enrichmentError: null } : {}),
      ...(status === 'pending' || status === 'processing'
        ? { enrichmentStartedAt: new Date() }
        : {}),
      ...(status === 'succeeded' ? { enrichedAt: new Date() } : {}),
    }),

  /** Set (or clear, with null) the per-job async-callback token. */
  setEnrichmentJobToken: async (videoId: string, token: string | null): Promise<void> =>
    setOnVideo(videoId, { enrichmentJobToken: token }),

  /** Persist the latest enrichment progress checkpoint (validated upstream). */
  setEnrichmentProgress: async (videoId: string, progress: unknown): Promise<void> =>
    setOnVideo(videoId, { enrichmentProgress: progress }),

  /**
   * Begin an enrichment run with one conditional write: the job flips to
   * `processing` and records its start unless it is already `processing` with
   * a fresh start (`mayBeginRunFilter`). The trigger action and the post-save
   * dispatch can both reach the runner for one video; only one of them passes
   * this write. Returns true iff THIS caller began it.
   */
  beginEnrichmentRun: async (videoId: string, now: Date): Promise<boolean> =>
    setIfMatched(
      { _id: videoId, ...mayBeginRunFilter('enrichmentStatus', 'enrichmentStartedAt', now) },
      { enrichmentStatus: 'processing', enrichmentStartedAt: now, enrichmentError: null }
    ),

  /**
   * Atomically claim the enrichment job iff the stored token matches AND the
   * job is still processing, clearing the single-use token so only ONE
   * concurrent callback wins.
   */
  claimEnrichmentJobToken: async (videoId: string, token: string): Promise<boolean> =>
    setIfMatched(
      { _id: videoId, enrichmentJobToken: token, enrichmentStatus: 'processing' },
      { enrichmentJobToken: null }
    ),

  /** Read the enrichment lifecycle + dispatch context, or null when missing. */
  getEnrichmentState: async (videoId: string): Promise<VideoEnrichmentState | null> =>
    runQuery(async () => {
      const stored = await dataModel('video').findById(videoId, projectionOf(STATE_FIELDS)).lean();
      return stored && toPartialRow('video', stored, STATE_FIELDS);
    }),
};
