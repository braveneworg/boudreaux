/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type { DigitalFormatType } from '@/lib/constants/digital-formats';
import { dataModel } from '@/lib/mongoose';
import { DataError } from '@/lib/types/domain/errors';

import { groupBy } from './group-by';
import { toPartialRow, toRow, type Row } from './stored-rows';
import { runTransaction } from './transaction';

import type { ClientSession } from 'mongoose';

type FormatRow = Row<'releaseDigitalFormat'>;

/** A digital format with its track files in track order. */
export type ReleaseDigitalFormatWithFiles = FormatRow & {
  files: Array<Row<'releaseDigitalFormatFile'>>;
};

/** One track of a replacement. */
export interface TrackFileInput {
  trackNumber: number;
  s3Key: string;
  fileName: string;
  fileSize: bigint;
  mimeType: string;
  title?: string;
  duration?: number;
}

/** What a replacement did: the format, how many tracks it now holds, and the keys it let go. */
export interface TrackReplacement {
  formatId: string;
  fileCount: number;
  replacedKeys: string[];
}

/** Refuse, as Prisma's `connect` did, a format on a release that is not stored. */
export const requireRelease = async (releaseId: string, session: ClientSession): Promise<void> => {
  const stored = await dataModel('release').countDocuments({ _id: releaseId }).session(session);
  if (stored === 0) {
    throw new DataError('NOT_FOUND', 'A digital format names a release that is not stored');
  }
};

/** Stored formats, each with its track files in track order; no file read for no formats. */
export const withFiles = async (
  stored: readonly unknown[],
  session: ClientSession | null = null
): Promise<ReleaseDigitalFormatWithFiles[]> => {
  const formats = stored.map((format) => toRow('releaseDigitalFormat', format));
  if (formats.length === 0) return [];
  const files = (
    await dataModel('releaseDigitalFormatFile')
      .find({ formatId: { $in: formats.map(({ id }) => id) } })
      .sort({ trackNumber: 1 })
      .session(session)
      .lean()
  ).map((file) => toRow('releaseDigitalFormatFile', file));
  const byFormat = groupBy(files, ({ formatId }) => formatId);
  return formats.map((format) => ({ ...format, files: byFormat.get(format.id) ?? [] }));
};

/** Recount a format's tracks and their total size from the stored tracks, and answer the format. */
export const recountTracks = async (
  formatId: string,
  session: ClientSession | null = null
): Promise<FormatRow> => {
  const sizes = (
    await dataModel('releaseDigitalFormatFile')
      .find({ formatId }, { fileSize: 1 })
      .session(session)
      .lean()
  ).map((file) => toPartialRow('releaseDigitalFormatFile', file, ['fileSize']).fileSize);
  const totalFileSize = sizes.reduce((total, size) => total + size, BigInt(0));
  return toRow(
    'releaseDigitalFormat',
    await dataModel('releaseDigitalFormat')
      .findOneAndUpdate(
        { _id: formatId },
        { $set: { trackCount: sizes.length, totalFileSize } },
        { returnDocument: 'after' }
      )
      .session(session)
      .orFail()
      .lean()
  );
};

/** The id of the release's format of the type, restored when withdrawn, or created with no tracks. */
const restoredOrCreated = async (
  releaseId: string,
  formatType: DigitalFormatType,
  session: ClientSession
): Promise<string> => {
  const restored = await dataModel('releaseDigitalFormat')
    .findOneAndUpdate(
      { releaseId, formatType },
      { $set: { deletedAt: null } },
      { returnDocument: 'after' }
    )
    .session(session)
    .lean();
  if (restored) return String(restored._id);
  await requireRelease(releaseId, session);
  const [created] = await dataModel('releaseDigitalFormat').create(
    [{ releaseId, formatType, trackCount: 0 }],
    {
      session,
    }
  );
  return String(created._id);
};

/**
 * Replace a format's track files in one transaction: restore or create the
 * parent, delete its old tracks, insert the new ones and recount. A failure
 * part-way leaves the previous tracks and counts.
 */
export const replaceFormatTracks = (
  releaseId: string,
  formatType: DigitalFormatType,
  files: ReadonlyArray<TrackFileInput>
): Promise<TrackReplacement> =>
  runTransaction(async (session) => {
    const formatId = await restoredOrCreated(releaseId, formatType, session);
    const replaced = await dataModel('releaseDigitalFormatFile')
      .find({ formatId }, { s3Key: 1 })
      .session(session)
      .lean();
    await dataModel('releaseDigitalFormatFile').deleteMany({ formatId }).session(session);
    const created = await dataModel('releaseDigitalFormatFile').insertMany(
      files.map(({ title, duration, ...file }) => ({
        formatId,
        ...file,
        ...(title && { title }),
        ...(duration && { duration }),
      })),
      { session }
    );
    await recountTracks(formatId, session);
    return {
      formatId,
      fileCount: created.length,
      replacedKeys: replaced.map(
        (file) => toPartialRow('releaseDigitalFormatFile', file, ['s3Key']).s3Key
      ),
    };
  });
