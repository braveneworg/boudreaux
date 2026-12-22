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
import { runQuery } from './_internal/map-mongo-error';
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
 * Data access for videos. Returns hand-written domain types; failures
 * surface as a `DataError`.
 */
export class VideoRepository {
  // The listings, searches and counts; see `_internal/video-listings.ts`.
  static findMany = videoListings.findMany;
  static findPublished = videoListings.findPublished;
  static countPublished = videoListings.countPublished;
  static findManyByIds = videoListings.findManyByIds;
  static searchPublished = videoListings.searchPublished;
  static count = videoListings.count;

  // The enrichment job; see `_internal/video-enrichment-job.ts`.
  static setEnrichmentStatus = videoEnrichmentJob.setEnrichmentStatus;
  static setEnrichmentJobToken = videoEnrichmentJob.setEnrichmentJobToken;
  static setEnrichmentProgress = videoEnrichmentJob.setEnrichmentProgress;
  static beginEnrichmentRun = videoEnrichmentJob.beginEnrichmentRun;
  static claimEnrichmentJobToken = videoEnrichmentJob.claimEnrichmentJobToken;
  static getEnrichmentState = videoEnrichmentJob.getEnrichmentState;

  /** Create a new video, under the id given when there is one. */
  static async create(data: CreateVideoData): Promise<Video> {
    return runQuery(async () => {
      const created = await dataModel('video').create(createdFields(data));
      return toRow('video', created.toObject());
    });
  }

  /** Find a video by id. Returns `null` when not found. */
  static async findById(id: string): Promise<Video | null> {
    return runQuery(async () => {
      const stored = await dataModel('video').findById(id).lean();
      return stored && toRow('video', stored);
    });
  }

  /**
   * Update the fields given of a video. The publish/unpublish and
   * archive/restore flows all pass through this by setting `publishedAt` /
   * `archivedAt`. NOT_FOUND when no video has the id.
   */
  static async update(id: string, data: UpdateVideoData): Promise<Video> {
    return runQuery(async () =>
      toRow(
        'video',
        await dataModel('video')
          .findOneAndUpdate({ _id: id }, { $set: givenFields(data) }, { returnDocument: 'after' })
          .orFail()
          .lean()
      )
    );
  }

  /**
   * Persist one ffprobe pass, guarded against the replaced-file race: the
   * update matches on BOTH the id and the s3Key that was actually probed, so
   * a stale probe of a file replaced mid-flight writes nothing. Returns
   * whether the video was written.
   */
  static async saveProbeResult(
    videoId: string,
    probedS3Key: string,
    data: SaveProbeResultData
  ): Promise<boolean> {
    return runQuery(async () => {
      const { matchedCount } = await dataModel('video').updateOne(
        { _id: videoId, s3Key: probedS3Key },
        { $set: givenFields(data) }
      );
      return matchedCount > 0;
    });
  }

  /**
   * Hard-delete a video by id in one transaction, with its artist credits,
   * producer credits and enrichment suggestions first: a video is refused
   * its delete while any of them points at it.
   */
  static async delete(id: string): Promise<Video> {
    return runTransaction(async (session) => {
      const stored = await dataModel('video').findOne({ _id: id }).session(session).orFail().lean();
      const ofVideo = { videoId: id };
      await dataModel('videoArtist').deleteMany(ofVideo).session(session);
      await dataModel('videoProducer').deleteMany(ofVideo).session(session);
      await dataModel('videoEnrichmentSuggestion').deleteMany(ofVideo).session(session);
      await deleteRecords('video', { _id: id }, session);
      return toRow('video', stored);
    });
  }
}
