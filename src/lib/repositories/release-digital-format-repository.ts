/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import 'server-only';

import type { DigitalFormatType } from '@/lib/constants/digital-formats';
import { dataModel } from '@/lib/mongoose';

import { deleteRecords } from './_internal/delete-records';
import { digitalFormatFilter } from './_internal/digital-format-filter';
import {
  recountTracks,
  replaceFormatTracks,
  withFiles,
  type ReleaseDigitalFormatWithFiles,
  type TrackFileInput,
  type TrackReplacement,
} from './_internal/format-tracks';
import { runQuery } from './_internal/map-mongo-error';
import { requireStored } from './_internal/require-stored';
import { toRow, type Row } from './_internal/stored-rows';
import { runTransaction } from './_internal/transaction';

export type { ReleaseDigitalFormatWithFiles, TrackFileInput, TrackReplacement };

/** One digital format of a release. */
export type ReleaseDigitalFormat = Row<'releaseDigitalFormat'>;

/** The fields a new format is stored with; its release is named as Prisma's `connect` named it. */
export interface CreateDigitalFormatData {
  release: { connect: { id: string } };
  formatType: string;
  s3Key?: string | null;
  fileName?: string | null;
  fileSize?: bigint | null;
  mimeType?: string | null;
  trackCount?: number;
  totalFileSize?: bigint | null;
  checksum?: string | null;
  deletedAt?: Date | null;
  uploadedAt?: Date;
}

/** Set `fields` on the release's format of the type, answering it; NOT_FOUND when there is none. */
const updateFormat = (
  releaseId: string,
  formatType: DigitalFormatType,
  fields: Partial<Pick<ReleaseDigitalFormat, 'deletedAt' | 's3Key'>>
): Promise<ReleaseDigitalFormat> =>
  runQuery(async () =>
    toRow(
      'releaseDigitalFormat',
      await dataModel('releaseDigitalFormat')
        .findOneAndUpdate({ releaseId, formatType }, { $set: fields }, { returnDocument: 'after' })
        .orFail()
        .lean()
    )
  );

/**
 * Data access for the digital formats of releases, as the format admin, the
 * upload service and the download gate use them. A hard delete goes through
 * the delete rules, taking the tracks with it; failures surface as a
 * `DataError`.
 */
export class ReleaseDigitalFormatRepository {
  /**
   * Create a format on a stored release; NOT_FOUND when the release is not
   * stored, DUPLICATE when it already has a format of the type.
   */
  async create({ release, ...fields }: CreateDigitalFormatData): Promise<ReleaseDigitalFormat> {
    const releaseId = release.connect.id;
    return runTransaction(async (session) => {
      await requireStored('release', [releaseId], session);
      const [created] = await dataModel('releaseDigitalFormat').create([{ releaseId, ...fields }], {
        session,
      });
      return toRow('releaseDigitalFormat', created.toObject());
    });
  }

  /** The active format of the type, with its track files in track order; null when there is none. */
  async findByReleaseAndFormat(
    releaseId: string,
    formatType: DigitalFormatType
  ): Promise<ReleaseDigitalFormatWithFiles | null> {
    return runQuery(async () => {
      const stored = await dataModel('releaseDigitalFormat')
        .findOne({ releaseId, formatType, ...digitalFormatFilter.active })
        .lean();
      if (!stored) return null;
      const [format] = await withFiles([stored]);
      return format;
    });
  }

  /**
   * The active format of the type, without its files, for the download
   * authorization flow; null when there is none.
   */
  async findActiveByReleaseAndFormat(
    releaseId: string,
    formatType: DigitalFormatType
  ): Promise<ReleaseDigitalFormat | null> {
    return runQuery(async () => {
      const stored = await dataModel('releaseDigitalFormat')
        .findOne({ releaseId, formatType, ...digitalFormatFilter.active })
        .lean();
      return stored ? toRow('releaseDigitalFormat', stored) : null;
    });
  }

  /** The release's active formats in stored order, each with its track files in track order. */
  async findAllByRelease(releaseId: string): Promise<ReleaseDigitalFormatWithFiles[]> {
    return runQuery(async () =>
      withFiles(
        await dataModel('releaseDigitalFormat')
          .find({ releaseId, ...digitalFormatFilter.active })
          .sort({ _id: 1 })
          .lean()
      )
    );
  }

  /**
   * Every digital format of a release, withdrawn ones included, with their
   * track files. The download gate reads this: whether a withdrawn format may
   * still be delivered is the gate's decision, not the query's (ADR-0018).
   */
  async findAllByReleaseIncludingWithdrawn(
    releaseId: string
  ): Promise<ReleaseDigitalFormatWithFiles[]> {
    return runQuery(async () =>
      withFiles(await dataModel('releaseDigitalFormat').find({ releaseId }).sort({ _id: 1 }).lean())
    );
  }

  /** Withdraw a format by stamping `deletedAt`; its key is kept for restoration within the grace period. */
  async softDelete(
    releaseId: string,
    formatType: DigitalFormatType
  ): Promise<ReleaseDigitalFormat> {
    return updateFormat(releaseId, formatType, { deletedAt: new Date() });
  }

  /** Move a format's key, when its file is uploaded again; NOT_FOUND when there is no such format. */
  async updateS3Key(
    releaseId: string,
    formatType: DigitalFormatType,
    s3Key: string
  ): Promise<ReleaseDigitalFormat> {
    return updateFormat(releaseId, formatType, { s3Key });
  }

  /** Restore a withdrawn format within the grace period. */
  async restore(releaseId: string, formatType: DigitalFormatType): Promise<ReleaseDigitalFormat> {
    return updateFormat(releaseId, formatType, { deletedAt: null });
  }

  /**
   * Delete a format for good, after the grace period, with its track files
   * and any spotlight's link to it, by the delete rules; answers the format.
   */
  async hardDelete(
    releaseId: string,
    formatType: DigitalFormatType
  ): Promise<ReleaseDigitalFormat> {
    return runTransaction(async (session) => {
      const stored = await dataModel('releaseDigitalFormat')
        .findOne({ releaseId, formatType })
        .session(session)
        .orFail()
        .lean();
      await deleteRecords('releaseDigitalFormat', { _id: stored._id }, session);
      return toRow('releaseDigitalFormat', stored);
    });
  }

  /**
   * The formats withdrawn before `expiryDate`, for the cleanup job, in stored
   * order. `$lt` compares dates only, so an active format never matches.
   */
  async findExpiredDeleted(expiryDate: Date): Promise<ReleaseDigitalFormat[]> {
    return runQuery(async () =>
      (
        await dataModel('releaseDigitalFormat')
          .find({ deletedAt: { $lt: expiryDate } })
          .sort({ _id: 1 })
          .lean()
      ).map((format) => toRow('releaseDigitalFormat', format))
    );
  }

  /**
   * Replace a format's track files in one transaction: restore or create the
   * parent, delete its old tracks, create the new ones and recount. A failure
   * part-way leaves the previous tracks and counts.
   */
  async replaceTracks(
    releaseId: string,
    formatType: DigitalFormatType,
    files: ReadonlyArray<TrackFileInput>
  ): Promise<TrackReplacement> {
    return replaceFormatTracks(releaseId, formatType, files);
  }

  /**
   * The keys, out of `keys`, that a format row (the legacy single-file key)
   * or a track row references. Withdrawn formats count: their files are kept
   * until the format is hard-deleted.
   */
  async findReferencedS3Keys(keys: ReadonlyArray<string>): Promise<string[]> {
    if (keys.length === 0) return [];
    const filter = { s3Key: { $in: [...keys] } };
    return runQuery(async () => {
      const [formatKeys, trackKeys]: unknown[][] = await Promise.all([
        dataModel('releaseDigitalFormat').distinct('s3Key', filter),
        dataModel('releaseDigitalFormatFile').distinct('s3Key', filter),
      ]);
      return [...new Set([...formatKeys, ...trackKeys].map(String))];
    });
  }

  /** Recalculate a format's trackCount and totalFileSize from its track files. */
  async updateTrackCounts(formatId: string): Promise<ReleaseDigitalFormat> {
    return runQuery(() => recountTracks(formatId));
  }
}
