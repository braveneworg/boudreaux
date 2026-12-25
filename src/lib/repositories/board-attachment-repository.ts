/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import 'server-only';

import { dataModel } from '@/lib/mongoose';
import type {
  BoardAttachmentRecord,
  BoardDraftCreate,
  CreateBoardAttachmentData,
} from '@/lib/types/domain/board-attachment';

import { boardAttachmentJob } from './_internal/board-attachment-job';
import { boardDraftFilter } from './_internal/board-draft-filter';
import { claimMemberRow } from './_internal/board-member-claim';
import { deleteRecord } from './_internal/delete-records';
import { runQuery } from './_internal/map-mongo-error';
import { toRow, type Row } from './_internal/stored-rows';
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
 * offered here too.
 */
export class BoardAttachmentRepository {
  // The re-encode job; see `_internal/board-attachment-job.ts`.
  static markReencodePending = boardAttachmentJob.markReencodePending;
  static beginReencodeRun = boardAttachmentJob.beginReencodeRun;
  static setReencodeJobToken = boardAttachmentJob.setReencodeJobToken;
  static claimReencodeJobToken = boardAttachmentJob.claimReencodeJobToken;
  static setReencodeProgress = boardAttachmentJob.setReencodeProgress;
  static recordReencodeFailed = boardAttachmentJob.recordReencodeFailed;
  static recordReencoded = boardAttachmentJob.recordReencoded;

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
  static async createDraft(data: CreateBoardAttachmentData, now: Date): Promise<BoardDraftCreate> {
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
  }

  /** Find an attachment by id. Returns `null` when not found. */
  static async findById(id: string): Promise<BoardAttachmentRecord | null> {
    return runQuery(async () => {
      const stored = await dataModel('boardAttachment').findOne({ _id: id }).lean();
      return stored && toAttachment(stored);
    });
  }

  /**
   * Whether any attachment was made from an upload: a draft, a row marked
   * discarded, or one a message carries. The upload is that row's to delete.
   */
  static async hasAttachmentMadeFrom(uploadKey: string): Promise<boolean> {
    return runQuery(async () => {
      const made = await dataModel('boardAttachment').exists({ uploadKey });
      return made !== null;
    });
  }

  /** The draft with an id, or `null`: also once a message carries the attachment. */
  static async findDraftById(id: string): Promise<BoardAttachmentRecord | null> {
    return runQuery(async () => {
      const stored = await dataModel('boardAttachment').findOne(boardDraftFilter.withId(id)).lean();
      return stored && toAttachment(stored);
    });
  }

  /** An author's draft, or `null`. The newest, should a write ever have left two. */
  static async findDraftOf(authorId: string): Promise<BoardAttachmentRecord | null> {
    return runQuery(async () => {
      const stored = await dataModel('boardAttachment')
        .findOne(boardDraftFilter.heldBy(authorId))
        .sort({ createdAt: -1 })
        .lean();
      return stored && toAttachment(stored);
    });
  }

  /** The attachments posted with any of these messages. */
  static async findByMessageIds(messageIds: string[]): Promise<BoardAttachmentRecord[]> {
    if (messageIds.length === 0) {
      return [];
    }

    return runQuery(async () => {
      const stored = await dataModel('boardAttachment')
        .find({ messageId: { $in: messageIds } })
        .lean();
      return stored.map(toAttachment);
    });
  }

  /**
   * What an author posted in messages that are approved: the attachments
   * whose files are, or were, on the CDN. Whether the author is removed from
   * the board is not looked at.
   */
  static async findApprovedByAuthor(authorId: string): Promise<BoardAttachmentRecord[]> {
    return runQuery(async () => {
      const stored = await dataModel('boardAttachment').find({ authorId }).lean();
      const attachments = stored.map(toAttachment);
      const messageIds = attachments.flatMap(({ messageId }) => messageId ?? []);
      const approved = await dataModel('boardMessage')
        .find({ _id: { $in: messageIds }, status: 'APPROVED' }, { _id: 1 })
        .lean();
      const approvedIds = new Set(approved.map(({ _id }) => String(_id)));
      return attachments.filter(({ messageId }) => messageId && approvedIds.has(messageId));
    });
  }

  /** Delete an attachment's row. Its files are the caller's to delete. */
  static async remove(id: string): Promise<void> {
    await deleteRecord('boardAttachment', id);
  }

  /**
   * Delete an attachment only while it is still a draft, and say whether it
   * was deleted: one a message claimed in the meantime stays with it, and
   * one marked discarded in the meantime is deleted when its re-encode
   * settles.
   */
  static async removeDraft(id: string): Promise<boolean> {
    return runQuery(async () => {
      const { deletedCount } = await dataModel('boardAttachment').deleteOne(
        boardDraftFilter.withId(id)
      );

      return deletedCount === 1;
    });
  }

  /**
   * Mark a draft discarded, and say whether it was marked. It is no draft
   * from this write on: no read of a draft finds it, no message can claim
   * it, and its author can hold another. One a message claimed in the
   * meantime, or that is gone, is not marked.
   *
   * @param now - The moment written as `discardedAt`.
   */
  static async markDraftDiscarded(id: string, now: Date): Promise<boolean> {
    return runQuery(async () => {
      const { matchedCount } = await dataModel('boardAttachment').updateOne(
        boardDraftFilter.withId(id),
        { $set: { discardedAt: now } }
      );

      return matchedCount === 1;
    });
  }

  /** The row with an id that was marked discarded, or `null`. */
  static async findDiscardedById(id: string): Promise<BoardAttachmentRecord | null> {
    return runQuery(async () => {
      const stored = await dataModel('boardAttachment')
        .findOne(boardDraftFilter.discardedWithId(id))
        .lean();
      return stored && toAttachment(stored);
    });
  }

  /**
   * Delete a row only while it is marked discarded, and say whether it was
   * deleted, so of two requests that delete it one deletes its files.
   */
  static async removeDiscarded(id: string): Promise<boolean> {
    return runQuery(async () => {
      const { deletedCount } = await dataModel('boardAttachment').deleteOne(
        boardDraftFilter.discardedWithId(id)
      );

      return deletedCount === 1;
    });
  }
}
