/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import 'server-only';

import { projectionOf, toPartialRow } from '@fakefour/data-models';

import type { BoardTopicPick } from '@/lib/board/board-pick';
import { dataModel } from '@/lib/mongoose';
import type {
  ArchivableMessage,
  ArchivedBoardPicks,
  BoardArchiveTarget,
} from '@/lib/types/domain/board-archive';

import { readArchivedPicks } from './_internal/board-archived-picks';
import { recountAround, recountReplies, recountTopic } from './_internal/board-counts';
import { boardMessageFilter } from './_internal/board-message-filter';
import { boardTopicFilter } from './_internal/board-topic-filter';
import { deleteRecords } from './_internal/delete-records';
import { isPresent, isUnset } from './_internal/filter-kit';
import { toDataError } from './_internal/map-mongo-error';
import { repository } from './_internal/repository';
import { runTransaction } from './_internal/transaction';

import type { BoardMessagePlace } from './_internal/board-counts';
import type { ClientSession } from 'mongoose';

const PLACE_FIELDS = ['topicId', 'parentId'] as const;
const STANDING_FIELDS = [
  'id',
  'authorId',
  'status',
  'hiddenAt',
  'archivedAt',
  'threadArchivedAt',
  'topicArchivedAt',
] as const;

/** A topic's description goes with its topic, and is never archived by itself. */
const inList = { isDescription: { $ne: true } };

/** What an archived topic or message is stamped with, and what clears it. */
const stampOf = (archivedBy: string, archivedAt: Date) => ({ archivedAt, archivedBy });
const NO_STAMP = { archivedAt: null, archivedBy: null };

/** Where a message sits, read inside the write's transaction. */
const placeOf = async (id: string, session: ClientSession): Promise<BoardMessagePlace> =>
  toPartialRow(
    'boardMessage',
    await dataModel('boardMessage')
      .findOne({ _id: id }, projectionOf(PLACE_FIELDS))
      .session(session)
      .orFail()
      .lean(),
    PLACE_FIELDS
  );

/** The messages of a topic that were replied to. */
const repliedToIn = async (topicId: string, session: ClientSession): Promise<string[]> => {
  const parentIds = await dataModel('boardMessage')
    .distinct('parentId', { topicId, ...isPresent('parentId') })
    .session(session);
  return parentIds.map(String);
};

/**
 * Data-access layer for what a moderator archives on the message board: a
 * topic, a message with its replies, one reply, or a tag or category. Archiving deletes
 * nothing. It stamps what was archived, and stamps apart what went with it,
 * so that restoring shows exactly what that archiving hid. A member's
 * removal keeps a stamp of its own, and neither undoes the other. Declared
 * through `repository()` (ADR-0037), so every method's failure leaves as a
 * `DataError`.
 *
 * Every method answers whether it changed anything: `false` when another
 * moderator was first, or there is nothing by that id.
 */
export const BoardArchiveRepository = repository({
  /** Archive a topic, with its description and every message in it. */
  archiveTopic: async (id: string, archivedBy: string, at: Date): Promise<boolean> =>
    runTransaction(async (session) => {
      const { matchedCount } = await dataModel('boardTopic')
        .updateOne({ _id: id, ...isUnset('archivedAt') }, { $set: stampOf(archivedBy, at) })
        .session(session);
      if (matchedCount === 0) {
        return false;
      }

      await dataModel('boardMessage')
        .updateMany({ topicId: id }, { $set: { topicArchivedAt: at } })
        .session(session);
      return true;
    }),

  /**
   * Show an archived topic again. Its counts are rewritten: a member may
   * have been removed or let back meanwhile.
   */
  restoreTopic: async (id: string): Promise<boolean> =>
    runTransaction(async (session) => {
      const { matchedCount } = await dataModel('boardTopic')
        .updateOne({ _id: id, ...boardTopicFilter.archived }, { $set: NO_STAMP })
        .session(session);
      if (matchedCount === 0) {
        return false;
      }

      await dataModel('boardMessage')
        .updateMany({ topicId: id }, { $set: { topicArchivedAt: null } })
        .session(session);
      // One at a time: a transaction's operations share one session.
      for (const parentId of await repliedToIn(id, session)) {
        await recountReplies(parentId, session);
      }
      await recountTopic(id, session);
      return true;
    }),

  /** Archive a message: a thread with its replies, or one reply. */
  archiveMessage: async (id: string, archivedBy: string, at: Date): Promise<boolean> =>
    runTransaction(async (session) => {
      const { matchedCount } = await dataModel('boardMessage')
        .updateOne(
          { _id: id, ...inList, ...isUnset('archivedAt') },
          { $set: stampOf(archivedBy, at) }
        )
        .session(session);
      if (matchedCount === 0) {
        return false;
      }

      await dataModel('boardMessage')
        .updateMany({ parentId: id }, { $set: { threadArchivedAt: at } })
        .session(session);
      await recountReplies(id, session);
      await recountAround(await placeOf(id, session), session);
      return true;
    }),

  /** Show an archived message again, with the replies that went with it. */
  restoreMessage: async (id: string): Promise<boolean> =>
    runTransaction(async (session) => {
      const { matchedCount } = await dataModel('boardMessage')
        .updateOne({ _id: id, ...boardMessageFilter.archived }, { $set: NO_STAMP })
        .session(session);
      if (matchedCount === 0) {
        return false;
      }

      await dataModel('boardMessage')
        .updateMany({ parentId: id }, { $set: { threadArchivedAt: null } })
        .session(session);
      await recountReplies(id, session);
      await recountAround(await placeOf(id, session), session);
      return true;
    }),

  /**
   * The approved messages of a topic, its description among them, or a
   * message and its replies, each as it stands now: what decides where the
   * files of their media are.
   */
  findApprovedIn: async ({ kind, id }: BoardArchiveTarget): Promise<ArchivableMessage[]> => {
    const inside = kind === 'topic' ? { topicId: id } : { $or: [{ _id: id }, { parentId: id }] };
    const stored = await dataModel('boardMessage')
      .find({ ...inside, status: 'APPROVED' }, projectionOf(STANDING_FIELDS))
      .sort({ createdAt: 1, _id: 1 })
      .lean();
    return stored.map((message) => toPartialRow('boardMessage', message, STANDING_FIELDS));
  },

  /**
   * Archive a tag or a category. It is listed and no topic is written: every
   * read of the topics leaves out what is listed. Which one may be archived
   * is the caller's to say.
   */
  archivePick: async (
    { kind, value }: BoardTopicPick,
    archivedBy: string,
    archivedAt: Date
  ): Promise<boolean> => {
    try {
      await dataModel('boardArchivedPick').create([{ kind, value, archivedAt, archivedBy }]);
      return true;
    } catch (error) {
      if (toDataError(error).code === 'DUPLICATE') {
        return false;
      }

      throw error;
    }
  },

  /** Take a tag or a category off the list, which shows it again on every topic that has it. */
  restorePick: async ({ kind, value }: BoardTopicPick): Promise<boolean> =>
    (await deleteRecords('boardArchivedPick', { kind, value })) > 0,

  /** The tags and categories that are archived. */
  findArchivedPicks: async (): Promise<ArchivedBoardPicks> => readArchivedPicks(),
});
