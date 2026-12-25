/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import 'server-only';

import { dataModel } from '@/lib/mongoose';
import type {
  CreateVideoData,
  SaveProbeResultData,
  UpdateVideoData,
  Video,
} from '@/lib/types/domain/video';

import { deleteRecords } from './_internal/delete-records';
import { givenFields } from './_internal/given-fields';
import { repository } from './_internal/repository';
import { toRow, type Row } from './_internal/stored-rows';
import { runTransaction } from './_internal/transaction';
import { videoEnrichmentJob } from './_internal/video-enrichment-job';
import { videoListings } from './_internal/video-listings';

import type { AssertExact } from './_internal/drift';

export type { VideoSummary } from './_internal/video-listings';

// Compile-time drift guard: fails `pnpm run typecheck` if the hand-written
// `Video` domain type diverges from the stored row.
type _VideoDrift = AssertExact<Video, Row<'video'>>;
const _videoDrift: _VideoDrift = true;

/** The stored fields of a new video: an id its caller chose is written as `_id`. */
const createdFields = ({ id, ...fields }: CreateVideoData): object =>
  id === undefined ? fields : { ...fields, _id: id };

/**
 * Data access for videos. Returns hand-written domain types. Declared
 * through `repository()` (ADR-0037), so every method's failure leaves as a
 * `DataError`.
 */
export const VideoRepository = repository({
  // The listings, searches and counts; see `_internal/video-listings.ts`.
  findMany: videoListings.findMany,
  findPublished: videoListings.findPublished,
  countPublished: videoListings.countPublished,
  findManyByIds: videoListings.findManyByIds,
  searchPublished: videoListings.searchPublished,
  count: videoListings.count,

  // The enrichment job; see `_internal/video-enrichment-job.ts`.
  setEnrichmentStatus: videoEnrichmentJob.setEnrichmentStatus,
  setEnrichmentJobToken: videoEnrichmentJob.setEnrichmentJobToken,
  setEnrichmentProgress: videoEnrichmentJob.setEnrichmentProgress,
  beginEnrichmentRun: videoEnrichmentJob.beginEnrichmentRun,
  claimEnrichmentJobToken: videoEnrichmentJob.claimEnrichmentJobToken,
  getEnrichmentState: videoEnrichmentJob.getEnrichmentState,

  /** Create a new video, under the id given when there is one. */
  create: async (data: CreateVideoData): Promise<Video> => {
    const created = await dataModel('video').create(createdFields(data));
    return toRow('video', created.toObject());
  },

  /** Find a video by id. Returns `null` when not found. */
  findById: async (id: string): Promise<Video | null> => {
    const stored = await dataModel('video').findById(id).lean();
    return stored && toRow('video', stored);
  },

  /**
   * Update the fields given of a video. The publish/unpublish and
   * archive/restore flows all pass through this by setting `publishedAt` /
   * `archivedAt`. NOT_FOUND when no video has the id.
   */
  update: async (id: string, data: UpdateVideoData): Promise<Video> =>
    toRow(
      'video',
      await dataModel('video')
        .findOneAndUpdate({ _id: id }, { $set: givenFields(data) }, { returnDocument: 'after' })
        .orFail()
        .lean()
    ),

  /**
   * Persist one ffprobe pass, guarded against the replaced-file race: the
   * update matches on BOTH the id and the s3Key that was actually probed, so
   * a stale probe of a file replaced mid-flight writes nothing. Returns
   * whether the video was written.
   */
  saveProbeResult: async (
    videoId: string,
    probedS3Key: string,
    data: SaveProbeResultData
  ): Promise<boolean> => {
    const { matchedCount } = await dataModel('video').updateOne(
      { _id: videoId, s3Key: probedS3Key },
      { $set: givenFields(data) }
    );
    return matchedCount > 0;
  },

  /**
   * Hard-delete a video by id in one transaction, with its artist credits,
   * producer credits and enrichment suggestions first: a video is refused
   * its delete while any of them points at it.
   */
  delete: async (id: string): Promise<Video> =>
    runTransaction(async (session) => {
      const stored = await dataModel('video').findOne({ _id: id }).session(session).orFail().lean();
      const ofVideo = { videoId: id };
      await dataModel('videoArtist').deleteMany(ofVideo).session(session);
      await dataModel('videoProducer').deleteMany(ofVideo).session(session);
      await dataModel('videoEnrichmentSuggestion').deleteMany(ofVideo).session(session);
      await deleteRecords('video', { _id: id }, session);
      return toRow('video', stored);
    }),
});
