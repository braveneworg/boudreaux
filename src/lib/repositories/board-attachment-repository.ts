/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import 'server-only';

import { prisma } from '@/lib/prisma';
import type {
  BoardAttachmentRecord,
  BoardDraftCreate,
  CreateBoardAttachmentData,
  ReencodedBoardAttachmentData,
} from '@/lib/types/domain/board-attachment';

import { mayBeginRunWhere } from './_internal/async-job-where';
import { BOARD_WRITE_ATTEMPTS } from './_internal/board-counts';
import { runQuery } from './_internal/map-prisma-error';
import { isUnset } from './_internal/where-kit';
import { retryOnWriteConflict } from './_internal/write-conflict';

import type { AssertExact } from './_internal/drift';
import type { Prisma } from '@prisma/client';

// Fail `pnpm run typecheck` if the hand-written record drifts from its payload.
type _RecordDrift = AssertExact<
  BoardAttachmentRecord,
  Prisma.BoardAttachmentGetPayload<Record<string, never>>
>;
const _recordDrift: _RecordDrift = true;

/** An author's draft: what they uploaded and have not posted with a message. */
const draftOf = (authorId: string) =>
  ({ authorId, AND: [isUnset('messageId')] }) satisfies Prisma.BoardAttachmentWhereInput;

/**
 * Data-access layer for the video and audio attached to board messages
 * (ADR-0034). The only layer that touches Prisma for them, but for the one
 * write that posts a draft with its message, which is the message
 * repository's. Each row is also one re-encode job, so the async job
 * lifecycle's writes live here too (see the job runner).
 */
export class BoardAttachmentRepository {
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
    const created = await retryOnWriteConflict(
      () =>
        runQuery(() =>
          prisma.$transaction(async (tx) => {
            await tx.boardMember.upsert({
              where: { userId: authorId },
              create: { userId: authorId },
              update: { updatedAt: now },
            });
            const held = await tx.boardAttachment.count({ where: draftOf(authorId) });

            return held > 0 ? null : tx.boardAttachment.create({ data });
          })
        ),
      BOARD_WRITE_ATTEMPTS
    );

    return created ? { status: 'created', attachment: created } : { status: 'taken' };
  }

  /** Find an attachment by id. Returns `null` when not found. */
  static async findById(id: string): Promise<BoardAttachmentRecord | null> {
    return prisma.boardAttachment.findUnique({ where: { id } });
  }

  /** An author's draft, or `null`. The newest, should a write ever have left two. */
  static async findDraftOf(authorId: string): Promise<BoardAttachmentRecord | null> {
    return prisma.boardAttachment.findFirst({
      where: draftOf(authorId),
      orderBy: { createdAt: 'desc' },
    });
  }

  /** The attachments posted with any of these messages. */
  static async findByMessageIds(messageIds: string[]): Promise<BoardAttachmentRecord[]> {
    if (messageIds.length === 0) {
      return [];
    }

    return prisma.boardAttachment.findMany({ where: { messageId: { in: messageIds } } });
  }

  /**
   * What an author posted in messages that are approved: the attachments
   * whose files are, or were, on the CDN. Whether the author is removed from
   * the board is not looked at.
   */
  static async findApprovedByAuthor(authorId: string): Promise<BoardAttachmentRecord[]> {
    return prisma.boardAttachment.findMany({
      where: { authorId, message: { is: { status: 'APPROVED' } } },
    });
  }

  /** Delete an attachment's row. Its files are the caller's to delete. */
  static async remove(id: string): Promise<void> {
    await prisma.boardAttachment.delete({ where: { id } });
  }

  /**
   * Delete an attachment only while it is still a draft, and say whether it
   * was deleted: one a message claimed in the meantime stays with it.
   */
  static async removeDraft(id: string): Promise<boolean> {
    const { count } = await prisma.boardAttachment.deleteMany({
      where: { id, AND: [isUnset('messageId')] },
    });

    return count === 1;
  }

  /**
   * Mark the re-encode `pending`, recording its start in the same write: the
   * stale window reads an in-flight job with no start as abandoned.
   */
  static async markReencodePending(id: string, startedAt: Date): Promise<void> {
    await prisma.boardAttachment.update({
      where: { id },
      data: {
        reencodeStatus: 'pending',
        reencodeStartedAt: startedAt,
        reencodeError: null,
        reencodeProgress: null,
      },
    });
  }

  /**
   * Begin a re-encode run with one conditional write (`mayBeginRunWhere`, the
   * runner gate as a `where`). Returns true iff this caller began it.
   */
  static async beginReencodeRun(id: string, now: Date): Promise<boolean> {
    const { count } = await prisma.boardAttachment.updateMany({
      where: { id, AND: [mayBeginRunWhere('reencodeStatus', 'reencodeStartedAt', now)] },
      data: { reencodeStatus: 'processing', reencodeStartedAt: now, reencodeError: null },
    });

    return count === 1;
  }

  /** Set, or clear with `null`, the per-job callback token. */
  static async setReencodeJobToken(id: string, token: string | null): Promise<void> {
    await prisma.boardAttachment.update({ where: { id }, data: { reencodeJobToken: token } });
  }

  /**
   * Claim the job iff the stored token matches and the job is still
   * processing, clearing the single-use token so only one callback wins.
   */
  static async claimReencodeJobToken(id: string, token: string): Promise<boolean> {
    const { count } = await prisma.boardAttachment.updateMany({
      where: { id, reencodeJobToken: token, reencodeStatus: 'processing' },
      data: { reencodeJobToken: null },
    });

    return count === 1;
  }

  /** Store the latest progress checkpoint, validated upstream. */
  static async setReencodeProgress(id: string, progress: Prisma.InputJsonValue): Promise<void> {
    await prisma.boardAttachment.update({ where: { id }, data: { reencodeProgress: progress } });
  }

  /** Mark the re-encode failed with the reason it gave. */
  static async recordReencodeFailed(id: string, error: string): Promise<void> {
    await prisma.boardAttachment.update({
      where: { id },
      data: { reencodeStatus: 'failed', reencodeError: error },
    });
  }

  /** Store what a re-encode wrote and mark it succeeded, in one write. */
  static async recordReencoded(id: string, data: ReencodedBoardAttachmentData): Promise<void> {
    await prisma.boardAttachment.update({
      where: { id },
      data: { ...data, reencodeStatus: 'succeeded', reencodeError: null },
    });
  }
}
