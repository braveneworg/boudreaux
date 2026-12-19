/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import 'server-only';

import {
  hiddenBoardMessageView,
  toBoardMessageInTopicView,
  toBoardMessageView,
} from '@/lib/board/board-views';
import { toBoardOwnVote } from '@/lib/constants/board';
import type { BoardOwnVote } from '@/lib/constants/board';
import { canSeeBoardMessage } from '@/lib/repositories/board-message-repository';
import { BoardVoteRepository } from '@/lib/repositories/board-vote-repository';
import type {
  BoardMessageInTopicView,
  BoardMessageView,
  BoardViewer,
} from '@/lib/types/domain/board';
import type {
  BoardMessageInTopicRecord,
  BoardMessageReader,
  BoardMessageWithAuthorRecord,
} from '@/lib/types/domain/board-records';

import { boardAttachmentViewsFor } from './board-attachment-views';

/**
 * Messages as one reader is sent them (ADR-0032): each with the reader's own
 * vote and the attachment it was posted with.
 */

/** What a read needs to know of who is reading; `null` for a guest. */
export const boardReaderOf = (viewer: BoardViewer | null): BoardMessageReader | null =>
  viewer === null ? null : { id: viewer.id, isModerator: viewer.isModerator };

/** The reader's own vote on each of these messages, by message id. A guest has none. */
const votesOf = async (
  messages: { id: string }[],
  viewer: BoardViewer | null
): Promise<Map<string, BoardOwnVote>> => {
  const votes =
    viewer === null
      ? []
      : await BoardVoteRepository.findByUser(
          viewer.id,
          messages.map(({ id }) => id)
        );

  return new Map(votes.map(({ messageId, value }) => [messageId, toBoardOwnVote(value)]));
};

/**
 * Messages as their reader is sent them. A message the reader may not see is
 * sent as a placeholder: the page read returns one only when other members'
 * replies sit under it.
 */
export const boardMessageViewsFor = async (
  messages: BoardMessageWithAuthorRecord[],
  viewer: BoardViewer | null
): Promise<BoardMessageView[]> => {
  const reader = boardReaderOf(viewer);
  const [mine, attachments] = await Promise.all([
    votesOf(messages, viewer),
    boardAttachmentViewsFor(messages),
  ]);

  return messages.map((message) =>
    canSeeBoardMessage(message, reader)
      ? toBoardMessageView(message, mine.get(message.id) ?? 0, attachments.get(message.id) ?? null)
      : hiddenBoardMessageView(message)
  );
};

/**
 * Messages the reader may see, each with the title of its topic: what a
 * search found, or the moderators' queue. A result has the vote buttons a
 * message in its topic has, and one that showed no vote would take the
 * reader's away when they pressed it again.
 */
export const boardMessagesInTopicViewsFor = async (
  messages: BoardMessageInTopicRecord[],
  viewer: BoardViewer | null
): Promise<BoardMessageInTopicView[]> => {
  const [mine, attachments] = await Promise.all([
    votesOf(messages, viewer),
    boardAttachmentViewsFor(messages),
  ]);

  return messages.map((message) =>
    toBoardMessageInTopicView(
      message,
      mine.get(message.id) ?? 0,
      attachments.get(message.id) ?? null
    )
  );
};
