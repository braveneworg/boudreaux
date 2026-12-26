/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import 'server-only';

import { isBoardMessagePublic } from '@/lib/board/board-see-message';
import { toBoardMessageView } from '@/lib/board/board-views';
import {
  BOARD_MESSAGES_PER_MINUTE,
  BOARD_REPLY_LIMIT,
  BOARD_SEARCH_LIMIT,
} from '@/lib/constants/board';
import type { BoardVoteValue } from '@/lib/constants/board';
import { BoardMemberRepository } from '@/lib/repositories/board-member-repository';
import { BoardMessageRepository } from '@/lib/repositories/board-message-repository';
import { BoardTopicRepository } from '@/lib/repositories/board-topic-repository';
import { BoardVoteRepository } from '@/lib/repositories/board-vote-repository';
import type {
  BoardMessageCursor,
  BoardMessagePage,
  BoardMessageSearchView,
  BoardMessageView,
  BoardViewer,
  BoardVoteOutcome,
} from '@/lib/types/domain/board';
import type { BoardMessageMatch, BoardMessageRecord } from '@/lib/types/domain/board-records';
import type { PostBoardMessageInput } from '@/lib/validation/board-schema';

import { BoardAttachmentFiles } from './board-attachment-files';
import { MESSAGE_BODY } from './board-message-body';
import { boardMessageContentOf } from './board-message-content';
import {
  boardMessagesInTopicViewsFor,
  boardMessageViewsFor,
  boardReaderOf,
} from './board-reader-views';
import { assertCanTakePart, BoardRuleError } from './board-rules';

const MINUTE_MS = 60_000;

const TOO_FAST_MESSAGE = 'You are posting very fast. Wait a minute, then try again.';
const TOPIC_GONE_MESSAGE = 'That topic is no longer here.';
const NO_REPLY_MESSAGE = 'That message can’t be replied to.';
const THREAD_FULL_MESSAGE = 'This thread is full. Start a new message in the topic.';
const MESSAGE_GONE_MESSAGE = 'That message is no longer here.';

/**
 * Whether a message can be voted on and replied to: a public one in its
 * topic's list. A topic's description is not one: it is read under the topic's title.
 */
const isOpenToMembers = (message: BoardMessageRecord): boolean =>
  isBoardMessagePublic(message) && !message.isDescription;

/** Refuse a reply under anything but a public thread starter of the same topic with room left. */
const assertCanReplyTo = async (parentId: string, topicId: string): Promise<void> => {
  const parent = await BoardMessageRepository.findById(parentId);
  const open =
    parent !== null &&
    parent.topicId === topicId &&
    parent.parentId === null &&
    isOpenToMembers(parent);
  if (!open) {
    throw new BoardRuleError('NOT_FOUND', NO_REPLY_MESSAGE);
  }

  if (parent.replyCount >= BOARD_REPLY_LIMIT) {
    throw new BoardRuleError('LIMIT_EXCEEDED', THREAD_FULL_MESSAGE);
  }
};

const NOTHING_FOUND: BoardMessageSearchView = { total: 0, rows: [] };

/** The public messages a search matches, as the reader is sent them, with how many match in all. */
const found = async (
  match: BoardMessageMatch,
  viewer: BoardViewer | null
): Promise<BoardMessageSearchView> => {
  const { total, rows } = await BoardMessageRepository.search(match, BOARD_SEARCH_LIMIT);
  const views = await boardMessagesInTopicViewsFor(rows, viewer);

  const wordsOf = new Map(rows.map(({ id, bodyText }) => [id, bodyText]));

  return {
    total,
    rows: views.map((view) => ({ ...view, bodyText: wordsOf.get(view.id) ?? '' })),
  };
};

/** What a search for words looks for: the words, the members named like them, the topics about them. */
const termOf = async (text: string): Promise<BoardMessageMatch> => {
  const [authors, topicIds] = await Promise.all([
    BoardMemberRepository.findAuthorsByUsernameContaining(text),
    BoardTopicRepository.findIdsAbout(text),
  ]);

  return { text, authorIds: authors.map(({ id }) => id), topicIds };
};

/**
 * The board's messages (ADR-0032): reading a topic's, posting one, voting on
 * one and searching them. Messages here are written for the member and shown
 * as is.
 */
export class BoardMessageService {
  /**
   * A page of a topic's thread starters, oldest first: the newest `take`, or
   * the `take` before a cursor, with where the page before it starts.
   */
  static async page(
    topicId: string,
    viewer: BoardViewer | null,
    take: number,
    before?: BoardMessageCursor
  ): Promise<BoardMessagePage> {
    const rows = await BoardMessageRepository.findPage(
      topicId,
      boardReaderOf(viewer),
      take + 1,
      before
    );
    const shown = rows.slice(0, take);
    const oldest = shown.at(-1);

    return {
      rows: (await boardMessageViewsFor(shown, viewer)).toReversed(),
      before:
        rows.length > take && oldest ? { at: oldest.createdAt.toISOString(), id: oldest.id } : null,
    };
  }

  /** The replies under one message, oldest first. */
  static async replies(parentId: string, viewer: BoardViewer | null): Promise<BoardMessageView[]> {
    const replies = await BoardMessageRepository.findReplies(
      parentId,
      boardReaderOf(viewer),
      BOARD_REPLY_LIMIT
    );

    return boardMessageViewsFor(replies, viewer);
  }

  /**
   * Post a message, or a reply when `parentId` is given, with the author's
   * draft when `attachmentId` names one. Which one waits for a moderator is
   * `boardMessageContentOf`'s to say, and where the files of what it carries
   * are is `BoardAttachmentFiles`'s.
   *
   * @param now - The moment the posting limit is counted back from.
   */
  static async post(
    viewer: BoardViewer,
    { topicId, parentId, bodyHtml, attachmentId }: PostBoardMessageInput,
    now: Date = new Date()
  ): Promise<BoardMessageView> {
    assertCanTakePart(viewer);

    const since = new Date(now.getTime() - MINUTE_MS);
    const recent = await BoardMessageRepository.countByAuthorSince(viewer.id, since);
    if (recent >= BOARD_MESSAGES_PER_MINUTE) {
      throw new BoardRuleError('LIMIT_EXCEEDED', TOO_FAST_MESSAGE);
    }

    if ((await BoardTopicRepository.findListedById(topicId)) === null) {
      throw new BoardRuleError('NOT_FOUND', TOPIC_GONE_MESSAGE);
    }

    if (parentId !== null) {
      await assertCanReplyTo(parentId, topicId);
    }

    const { words, media } = await boardMessageContentOf(
      viewer,
      { bodyHtml, attachmentId, parentId },
      MESSAGE_BODY
    );
    const posted = await BoardAttachmentFiles.messagePosted(
      { topicId, authorId: viewer.id, parentId, ...words },
      media
    );

    return toBoardMessageView(posted.message, 0, posted);
  }

  /** Cast, take back or switch the member's vote on a public message. */
  static async vote(
    viewer: BoardViewer,
    messageId: string,
    value: BoardVoteValue
  ): Promise<BoardVoteOutcome> {
    assertCanTakePart(viewer);

    const message = await BoardMessageRepository.findById(messageId);
    if (message === null || !isOpenToMembers(message)) {
      throw new BoardRuleError('NOT_FOUND', MESSAGE_GONE_MESSAGE);
    }

    return BoardVoteRepository.cast({
      messageId,
      topicId: message.topicId,
      userId: viewer.id,
      value,
    });
  }

  /**
   * Search the public messages of every topic. Words find a message that
   * says them, one whose author's username holds them, and one in a topic
   * they are about (its title, a tag, its category); those found by the
   * topic alone are listed last. A term that starts with `@` finds only what
   * the member of that username wrote. Every reader is answered the same
   * messages, with how many match in all; each is marked with the reader's
   * own vote.
   */
  static async search(term: string, viewer: BoardViewer | null): Promise<BoardMessageSearchView> {
    const text = term.trim();
    if (!text.startsWith('@')) {
      return text === '' ? NOTHING_FOUND : found(await termOf(text), viewer);
    }

    const name = text.slice(1).trim();
    if (name === '') {
      return NOTHING_FOUND;
    }

    const [author] = await BoardMemberRepository.findAuthorsByUsernames([name]);

    return author ? found({ authorId: author.id }, viewer) : NOTHING_FOUND;
  }
}
