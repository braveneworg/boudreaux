/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import 'server-only';

import {
  hiddenBoardMessageView,
  toBoardMessageInTopicView,
  toBoardMessageView,
} from '@/lib/board/board-views';
import {
  BOARD_MESSAGE_MAX,
  BOARD_MESSAGES_PER_MINUTE,
  BOARD_REPLY_LIMIT,
  BOARD_SEARCH_LIMIT,
} from '@/lib/constants/board';
import { BoardMemberRepository } from '@/lib/repositories/board-member-repository';
import {
  BoardMessageRepository,
  canSeeBoardMessage,
} from '@/lib/repositories/board-message-repository';
import { BoardTopicRepository } from '@/lib/repositories/board-topic-repository';
import { BoardVoteRepository } from '@/lib/repositories/board-vote-repository';
import type {
  BoardMessageCursor,
  BoardMessageInTopicView,
  BoardMessageMatch,
  BoardMessagePage,
  BoardMessageReader,
  BoardMessageView,
  BoardMessageWithAuthorRecord,
  BoardViewer,
  BoardVoteOutcome,
} from '@/lib/types/domain/board';
import {
  boardBodyHasLink,
  boardBodyText,
  boardMentionCandidates,
  sanitizeBoardBody,
} from '@/lib/utils/sanitize-board-html';

import { assertCanTakePart, BoardRuleError } from './board-rules';

/** What a member sends to post a message. `parentId` names the message a reply is under. */
export interface PostBoardMessageInput {
  topicId: string;
  parentId: string | null;
  bodyHtml: string;
}

const MINUTE_MS = 60_000;
/** How many typed `@names` one message has looked up; the rest stay plain text. */
const MENTION_LOOKUPS = 20;

const BODY_FIELD = 'bodyHtml';
const EMPTY_MESSAGE = 'Write a message first.';
const TOO_LONG_MESSAGE = `Keep a message to ${BOARD_MESSAGE_MAX.toLocaleString('en-US')} characters.`;
const TOO_FAST_MESSAGE = 'You are posting very fast. Wait a minute, then try again.';
const TOPIC_GONE_MESSAGE = 'That topic is no longer here.';
const NO_REPLY_MESSAGE = 'That message can’t be replied to.';
const THREAD_FULL_MESSAGE = 'This thread is full. Start a new message in the topic.';
const MESSAGE_GONE_MESSAGE = 'That message is no longer here.';

const readerOf = (viewer: BoardViewer | null): BoardMessageReader | null =>
  viewer === null ? null : { id: viewer.id, isModerator: viewer.isModerator };

/**
 * Messages as their reader is sent them, each with the reader's own vote. A
 * message the reader may not see is sent as a placeholder: the page read
 * returns one only when other members' replies sit under it.
 */
const viewsFor = async (
  messages: BoardMessageWithAuthorRecord[],
  viewer: BoardViewer | null
): Promise<BoardMessageView[]> => {
  const reader = readerOf(viewer);
  const votes =
    viewer === null
      ? []
      : await BoardVoteRepository.findByUser(
          viewer.id,
          messages.map(({ id }) => id)
        );
  const mine = new Map(votes.map(({ messageId, value }) => [messageId, value]));

  return messages.map((message) =>
    canSeeBoardMessage(message, reader)
      ? toBoardMessageView(message, mine.get(message.id) ?? 0)
      : hiddenBoardMessageView(message)
  );
};

/** Refuse a reply under anything but a public thread starter of the same topic with room left. */
const assertCanReplyTo = async (parentId: string, topicId: string): Promise<void> => {
  const parent = await BoardMessageRepository.findById(parentId);
  const open =
    parent !== null &&
    parent.topicId === topicId &&
    parent.parentId === null &&
    canSeeBoardMessage(parent, null);
  if (!open) {
    throw new BoardRuleError('NOT_FOUND', NO_REPLY_MESSAGE);
  }

  if (parent.replyCount >= BOARD_REPLY_LIMIT) {
    throw new BoardRuleError('LIMIT_EXCEEDED', THREAD_FULL_MESSAGE);
  }
};

/**
 * What is stored of a body: sanitized, with the mentions of usernames that
 * exist set in bold, its text, and whether it holds a link.
 */
const storedBodyOf = async (
  rawHtml: string
): Promise<{ bodyHtml: string; bodyText: string; hasLink: boolean }> => {
  const candidates = boardMentionCandidates(rawHtml).slice(0, MENTION_LOOKUPS);
  const authors = await BoardMemberRepository.findAuthorsByUsernames(candidates);
  const known = new Set(authors.flatMap(({ username }) => username?.toLowerCase() ?? []));
  const bodyHtml = sanitizeBoardBody(rawHtml, known);
  const bodyText = boardBodyText(bodyHtml);

  if (bodyText === '') {
    throw new BoardRuleError('INVALID_INPUT', EMPTY_MESSAGE, BODY_FIELD);
  }

  if (bodyText.length > BOARD_MESSAGE_MAX) {
    throw new BoardRuleError('INVALID_INPUT', TOO_LONG_MESSAGE, BODY_FIELD);
  }

  return { bodyHtml, bodyText, hasLink: boardBodyHasLink(bodyHtml) };
};

const found = async (match: BoardMessageMatch): Promise<BoardMessageInTopicView[]> =>
  (await BoardMessageRepository.search(match, BOARD_SEARCH_LIMIT)).map((message) =>
    toBoardMessageInTopicView(message, 0)
  );

/**
 * The board's messages (ADR-0031): reading a topic's, posting one, voting on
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
    const rows = await BoardMessageRepository.findPage(topicId, readerOf(viewer), take + 1, before);
    const shown = rows.slice(0, take);
    const oldest = shown.at(-1);

    return {
      rows: (await viewsFor(shown, viewer)).toReversed(),
      before:
        rows.length > take && oldest ? { at: oldest.createdAt.toISOString(), id: oldest.id } : null,
    };
  }

  /** The replies under one message, oldest first. */
  static async replies(parentId: string, viewer: BoardViewer | null): Promise<BoardMessageView[]> {
    const replies = await BoardMessageRepository.findReplies(
      parentId,
      readerOf(viewer),
      BOARD_REPLY_LIMIT
    );

    return viewsFor(replies, viewer);
  }

  /**
   * Post a message, or a reply when `parentId` is given. A message with a
   * link is held for a moderator, unless a moderator wrote it.
   *
   * @param now - The moment the posting limit is counted back from.
   */
  static async post(
    viewer: BoardViewer,
    { topicId, parentId, bodyHtml }: PostBoardMessageInput,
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

    const body = await storedBodyOf(bodyHtml);
    const message = await BoardMessageRepository.create({
      topicId,
      authorId: viewer.id,
      parentId,
      ...body,
      status: body.hasLink && !viewer.isModerator ? 'HELD' : 'APPROVED',
    });

    return toBoardMessageView(message, 0);
  }

  /** Cast, take back or switch the member's vote on a public message. */
  static async vote(
    viewer: BoardViewer,
    messageId: string,
    value: 1 | -1
  ): Promise<BoardVoteOutcome> {
    assertCanTakePart(viewer);

    const message = await BoardMessageRepository.findById(messageId);
    if (message === null || !canSeeBoardMessage(message, null)) {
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
   * Search the public messages of every topic, newest first: by their words,
   * or by who wrote them for a term that starts with `@`.
   */
  static async search(term: string): Promise<BoardMessageInTopicView[]> {
    const text = term.trim();
    if (!text.startsWith('@')) {
      return text === '' ? [] : found({ text });
    }

    const name = text.slice(1).trim();
    if (name === '') {
      return [];
    }

    const [author] = await BoardMemberRepository.findAuthorsByUsernames([name]);

    return author ? found({ authorId: author.id }) : [];
  }
}
