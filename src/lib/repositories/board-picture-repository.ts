/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import 'server-only';

import { toRow, type Row } from '@fakefour/data-models';

import { dataModel } from '@/lib/mongoose';
import type { BoardPictureRecord, CreateBoardPictureData } from '@/lib/types/domain/board-picture';

import { boardMessageFilter } from './_internal/board-message-filter';
import { boardPictureFilter } from './_internal/board-picture-filter';
import { boardPictureJob } from './_internal/board-reencode-writes';
import { deleteRecord } from './_internal/delete-records';
import { isPresent } from './_internal/filter-kit';
import { repository } from './_internal/repository';

import type { AssertExact } from './_internal/drift';

// Fail `pnpm run typecheck` if the hand-written record drifts from the stored row.
type _RecordDrift = AssertExact<BoardPictureRecord, Row<'boardPicture'>>;
const _recordDrift: _RecordDrift = true;

const toPicture = (stored: unknown): BoardPictureRecord => toRow('boardPicture', stored);

const findPictures = async (filter: object): Promise<BoardPictureRecord[]> =>
  (await dataModel('boardPicture').find(filter).sort({ createdAt: -1, _id: -1 }).lean()).map(
    toPicture
  );

/**
 * Data-access layer for the pictures in board messages (ADR-0039), but for
 * the write that posts them with their message, which is the message
 * repository's. A picture no message holds is one its author uploaded and
 * has not posted. Each row is also one re-encode job. Declared through
 * `repository()` (ADR-0037), so every method's failure leaves as a
 * `DataError`.
 */
export const BoardPictureRepository = repository({
  // The re-encode job; see `_internal/board-reencode-writes.ts`.
  markReencodePending: boardPictureJob.markReencodePending,
  beginReencodeRun: boardPictureJob.beginReencodeRun,
  setReencodeJobToken: boardPictureJob.setReencodeJobToken,
  claimReencodeJobToken: boardPictureJob.claimReencodeJobToken,
  setReencodeProgress: boardPictureJob.setReencodeProgress,
  recordReencodeFailed: boardPictureJob.recordReencodeFailed,
  recordReencoded: boardPictureJob.recordReencoded,

  /**
   * Store a picture nobody has posted. One upload makes one picture: a
   * second with its key fails with `DUPLICATE`.
   */
  create: async (data: CreateBoardPictureData): Promise<BoardPictureRecord> => {
    const created = await dataModel('boardPicture').create(data);
    return toPicture(created.toObject());
  },

  /** Find a picture by id. Returns `null` when not found. */
  findById: async (id: string): Promise<BoardPictureRecord | null> => {
    const stored = await dataModel('boardPicture').findOne({ _id: id }).lean();
    return stored && toPicture(stored);
  },

  /** The picture made from an upload, or `null`. */
  findByUploadKey: async (uploadKey: string): Promise<BoardPictureRecord | null> => {
    const stored = await dataModel('boardPicture').findOne({ uploadKey }).lean();
    return stored && toPicture(stored);
  },

  /** What an author uploaded and has not posted, the newest first. */
  findWaitingOf: async (authorId: string): Promise<BoardPictureRecord[]> =>
    findPictures(boardPictureFilter.waitingOf(authorId)),

  /** The pictures posted in any of these messages. */
  findByMessageIds: async (messageIds: string[]): Promise<BoardPictureRecord[]> =>
    messageIds.length === 0 ? [] : findPictures({ messageId: { $in: messageIds } }),

  /**
   * What an author posted in messages that are approved and not archived:
   * the pictures whose files are on the CDN while the author is on the board.
   * Whether they are is not looked at.
   */
  findApprovedByAuthor: async (authorId: string): Promise<BoardPictureRecord[]> => {
    const pictures = await findPictures({ authorId, ...isPresent('messageId') });
    const approved = await dataModel('boardMessage')
      .find(
        {
          _id: { $in: pictures.flatMap(({ messageId }) => messageId ?? []) },
          ...boardMessageFilter.publicWithAuthor,
        },
        { _id: 1 }
      )
      .lean();
    const approvedIds = new Set(approved.map(({ _id }) => String(_id)));
    return pictures.filter(({ messageId }) => messageId && approvedIds.has(messageId));
  },

  /** Delete a picture's row. Its files are the caller's to delete. */
  remove: async (id: string): Promise<void> => {
    await deleteRecord('boardPicture', id);
  },

  /**
   * Delete a picture only while no message holds it, and say whether it was
   * deleted: one a message claimed in the meantime stays with it.
   */
  removeWaiting: async (id: string): Promise<boolean> => {
    const { deletedCount } = await dataModel('boardPicture').deleteOne(
      boardPictureFilter.waitingWithId(id)
    );

    return deletedCount === 1;
  },
});
