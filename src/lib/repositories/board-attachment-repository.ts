/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import 'server-only';

import { toRow, type Row } from '@fakefour/data-models';

import { dataModel } from '@/lib/mongoose';
import type {
  BoardAttachmentRecord,
  BoardDraftCreate,
  CreateBoardAttachmentData,
} from '@/lib/types/domain/board-attachment';

import { boardDraftFilter } from './_internal/board-draft-filter';
import { claimMemberRow } from './_internal/board-member-claim';
import { boardMessageFilter } from './_internal/board-message-filter';
import { boardAttachmentJob } from './_internal/board-reencode-writes';
import { deleteRecord } from './_internal/delete-records';
import { repository } from './_internal/repository';
import { runTransaction } from './_internal/transaction';

import type { AssertExact } from './_internal/drift';

// Fail `pnpm run typecheck` if the hand-written record drifts from the stored row.
type _RecordDrift = AssertExact<BoardAttachmentRecord, Row<'boardAttachment'>>;
const _recordDrift: _RecordDrift = true;

const toAttachment = (stored: unknown): BoardAttachmentRecord => toRow('boardAttachment', stored);

/**
 * Data-access layer for the video and audio attached to board messages
 * (ADR-0034), but for the one write that posts a draft with its message,
 * which is the message repository's. What a draft is has one definition,
 * `boardDraftFilter`, which that write is built from too; a row marked
 * discarded is no draft, and is found only by the reads named for it. Each
 * row is also one re-encode job, so the async job lifecycle's writes are
 * offered here too. Declared through `repository()` (ADR-0037), so every
 * method's failure leaves as a `DataError`.
 */
export const BoardAttachmentRepository = repository({
  // The re-encode job; see `_internal/board-reencode-writes.ts`.
  markReencodePending: boardAttachmentJob.markReencodePending,
  beginReencodeRun: boardAttachmentJob.beginReencodeRun,
  setReencodeJobToken: boardAttachmentJob.setReencodeJobToken,
  claimReencodeJobToken: boardAttachmentJob.claimReencodeJobToken,
  setReencodeProgress: boardAttachmentJob.setReencodeProgress,
  recordReencodeFailed: boardAttachmentJob.recordReencodeFailed,
  recordReencoded: boardAttachmentJob.recordReencoded,

  /**
   * Create an author's draft unless they already hold one. The count and the
   * insert are one transaction, and it writes the author's member row first:
   * on MongoDB two transactions that only insert never conflict, so without
   * that write two uploads confirmed at once would both be kept. Two that
   * both make the row collide on its unique index instead. Proved by
   * `board-attachment.contract.spec.ts`.
   *
   * @param now - The moment written to the member row.
   */
  createDraft: async (data: CreateBoardAttachmentData, now: Date): Promise<BoardDraftCreate> => {
    const { authorId } = data;

    return runTransaction(async (session) => {
      await claimMemberRow(authorId, now, session);
      const held = await dataModel('boardAttachment')
        .countDocuments(boardDraftFilter.heldBy(authorId))
        .session(session);
      if (held > 0) {
        return { status: 'taken' };
      }

      const [created] = await dataModel('boardAttachment').create([data], { session });
      return { status: 'created', attachment: toAttachment(created.toObject()) };
    });
  },

  /** Find an attachment by id. Returns `null` when not found. */
  findById: async (id: string): Promise<BoardAttachmentRecord | null> => {
    const stored = await dataModel('boardAttachment').findOne({ _id: id }).lean();
    return stored && toAttachment(stored);
  },

  /**
   * Whether any attachment was made from an upload: a draft, a row marked
   * discarded, or one a message carries. The upload is that row's to delete.
   */
  hasAttachmentMadeFrom: async (uploadKey: string): Promise<boolean> => {
    const made = await dataModel('boardAttachment').exists({ uploadKey });
    return made !== null;
  },

  /** The draft with an id, or `null`: also once a message carries the attachment. */
  findDraftById: async (id: string): Promise<BoardAttachmentRecord | null> => {
    const stored = await dataModel('boardAttachment').findOne(boardDraftFilter.withId(id)).lean();
    return stored && toAttachment(stored);
  },

  /** An author's draft, or `null`. The newest, should a write ever have left two. */
  findDraftOf: async (authorId: string): Promise<BoardAttachmentRecord | null> => {
    const stored = await dataModel('boardAttachment')
      .findOne(boardDraftFilter.heldBy(authorId))
      .sort({ createdAt: -1 })
      .lean();
    return stored && toAttachment(stored);
  },

  /** The attachments posted with any of these messages. */
  findByMessageIds: async (messageIds: string[]): Promise<BoardAttachmentRecord[]> => {
    if (messageIds.length === 0) {
      return [];
    }

    const stored = await dataModel('boardAttachment')
      .find({ messageId: { $in: messageIds } })
      .lean();
    return stored.map(toAttachment);
  },

  /**
   * What an author posted in messages that are approved and not archived:
   * the attachments whose files are on the CDN while the author is on the
   * board. Whether they are is not looked at.
   */
  findApprovedByAuthor: async (authorId: string): Promise<BoardAttachmentRecord[]> => {
    const stored = await dataModel('boardAttachment').find({ authorId }).lean();
    const attachments = stored.map(toAttachment);
    const messageIds = attachments.flatMap(({ messageId }) => messageId ?? []);
    const approved = await dataModel('boardMessage')
      .find({ _id: { $in: messageIds }, ...boardMessageFilter.publicWithAuthor }, { _id: 1 })
      .lean();
    const approvedIds = new Set(approved.map(({ _id }) => String(_id)));
    return attachments.filter(({ messageId }) => messageId && approvedIds.has(messageId));
  },

  /** Delete an attachment's row. Its files are the caller's to delete. */
  remove: async (id: string): Promise<void> => {
    await deleteRecord('boardAttachment', id);
  },

  /**
   * Delete an attachment only while it is still a draft, and say whether it
   * was deleted: one a message claimed in the meantime stays with it, and
   * one marked discarded in the meantime is deleted when its re-encode
   * settles.
   */
  removeDraft: async (id: string): Promise<boolean> => {
    const { deletedCount } = await dataModel('boardAttachment').deleteOne(
      boardDraftFilter.withId(id)
    );

    return deletedCount === 1;
  },

  /**
   * Mark a draft discarded, and say whether it was marked. It is no draft
   * from this write on: no read of a draft finds it, no message can claim
   * it, and its author can hold another. One a message claimed in the
   * meantime, or that is gone, is not marked.
   *
   * @param now - The moment written as `discardedAt`.
   */
  markDraftDiscarded: async (id: string, now: Date): Promise<boolean> => {
    const { matchedCount } = await dataModel('boardAttachment').updateOne(
      boardDraftFilter.withId(id),
      { $set: { discardedAt: now } }
    );

    return matchedCount === 1;
  },

  /** The row with an id that was marked discarded, or `null`. */
  findDiscardedById: async (id: string): Promise<BoardAttachmentRecord | null> => {
    const stored = await dataModel('boardAttachment')
      .findOne(boardDraftFilter.discardedWithId(id))
      .lean();
    return stored && toAttachment(stored);
  },

  /**
   * Delete a row only while it is marked discarded, and say whether it was
   * deleted, so of two requests that delete it one deletes its files.
   */
  removeDiscarded: async (id: string): Promise<boolean> => {
    const { deletedCount } = await dataModel('boardAttachment').deleteOne(
      boardDraftFilter.discardedWithId(id)
    );

    return deletedCount === 1;
  },
});
