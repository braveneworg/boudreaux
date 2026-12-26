/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import 'server-only';

import { toRow, type Row } from '@fakefour/data-models';

import type { DigitalFormatType } from '@/lib/constants/digital-formats';
import { dataModel } from '@/lib/mongoose';

import { repository } from './_internal/repository';
import {
  downloadTracksOf,
  playableTracks,
  tracksTitled,
  tracksWithRelease,
  type PlaylistDownloadFile,
  type TrackFileWithRelease,
} from './_internal/track-file-graph';
import { runTransaction } from './_internal/transaction';

export type { PlaylistDownloadFile, TrackFileWithRelease };

/** One track file of a digital format. */
export type ReleaseDigitalFormatFile = Row<'releaseDigitalFormatFile'>;

/**
 * Data access for the track files of digital formats, as the format admin
 * and the playlist service use them. A track file is no delete rule's
 * parent, so it is deleted directly. Declared through `repository()`
 * (ADR-0037), so every method's failure leaves as a `DataError`.
 */
export const ReleaseDigitalFormatFileRepository = repository({
  /** Create a single track file; NOT_FOUND when its format is not stored. */
  create: async (data: {
    formatId: string;
    trackNumber: number;
    s3Key: string;
    fileName: string;
    fileSize: bigint;
    mimeType: string;
  }): Promise<ReleaseDigitalFormatFile> =>
    runTransaction(async (session) => {
      await dataModel('releaseDigitalFormat')
        .exists({ _id: data.formatId })
        .session(session)
        .orFail();
      const [created] = await dataModel('releaseDigitalFormatFile').create([data], { session });
      return toRow('releaseDigitalFormatFile', created.toObject());
    }),

  /**
   * Find all track files for a format, ordered by trackNumber
   */
  findAllByFormatId: async (formatId: string): Promise<ReleaseDigitalFormatFile[]> =>
    (
      await dataModel('releaseDigitalFormatFile').find({ formatId }).sort({ trackNumber: 1 }).lean()
    ).map((file) => toRow('releaseDigitalFormatFile', file)),

  /**
   * Find a specific track file by formatId and trackNumber
   */
  findByFormatAndTrack: async (
    formatId: string,
    trackNumber: number
  ): Promise<ReleaseDigitalFormatFile | null> => {
    const file = await dataModel('releaseDigitalFormatFile')
      .findOne({ formatId, trackNumber })
      .lean();
    return file ? toRow('releaseDigitalFormatFile', file) : null;
  },

  /**
   * Delete all track files for a format (used before re-upload replacement)
   * @returns Count of deleted records
   */
  deleteAllByFormatId: async (formatId: string): Promise<number> => {
    const { deletedCount } = await dataModel('releaseDigitalFormatFile')
      .deleteMany({ formatId })
      .exec();
    return deletedCount;
  },

  /**
   * Delete a single track file by ID, returning it; NOT_FOUND when there is none.
   */
  deleteById: async (id: string): Promise<ReleaseDigitalFormatFile> =>
    toRow(
      'releaseDigitalFormatFile',
      await dataModel('releaseDigitalFormatFile').findOneAndDelete({ _id: id }).orFail().lean()
    ),

  /**
   * Get the count of track files for a format
   */
  getFileCount: async (formatId: string): Promise<number> =>
    dataModel('releaseDigitalFormatFile').countDocuments({ formatId }).exec(),

  /**
   * Fetch track files by their ids, joining parent format and release.
   * Used by the playlist service to resolve playlist-item track references.
   * `fileSize` is never read — BigInt breaks JSON serialisation.
   */
  findManyByIdsWithRelease: async (ids: string[]): Promise<TrackFileWithRelease[]> =>
    tracksWithRelease(ids),

  /**
   * The track files among `ids` that anyone may play: MP3, on a published,
   * non-deleted release. Used by the message board for the song under a
   * picture.
   */
  findPlayableByIds: async (ids: string[]): Promise<TrackFileWithRelease[]> => playableTracks(ids),

  /**
   * Search track files by title (case-insensitive substring), restricted to
   * non-deleted MP3_320KBPS formats on published, non-deleted releases.
   * Ordered by title asc for deterministic results. Used by the playlist
   * media-search endpoint.
   */
  searchTracksByTitle: async (q: string, take: number): Promise<TrackFileWithRelease[]> =>
    tracksTitled(q, take),

  /**
   * Fetch every track file of `formatType` across a set of releases, restricted
   * to non-deleted formats on published, non-deleted releases. The playlist
   * download route matches these to items by (releaseId, trackNumber).
   */
  findManyByReleaseIdsAndFormatType: async (
    releaseIds: string[],
    formatType: DigitalFormatType
  ): Promise<PlaylistDownloadFile[]> => downloadTracksOf(releaseIds, formatType),
});
