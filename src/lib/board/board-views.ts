/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import 'server-only';

import { toBoardAccent } from '@/lib/constants/board';
import type { BoardOwnVote } from '@/lib/constants/board';
import type {
  BoardAuthor,
  BoardMessageInTopicView,
  BoardMessageView,
  BoardTopicRow,
} from '@/lib/types/domain/board';
import type { BoardAttachmentView } from '@/lib/types/domain/board-attachment';
import type { BoardPictureView } from '@/lib/types/domain/board-picture';
import type {
  BoardAuthorRecord,
  BoardMessageInTopicRecord,
  BoardMessageWithAuthorRecord,
  BoardTopicWithCreatorRecord,
} from '@/lib/types/domain/board-records';
import { gravatarHash } from '@/lib/utils/gravatar-hash';

/**
 * What a browser is sent of the board's records (ADR-0032). Every board
 * response is built here, so an email, a message's plain text and a
 * moderator's id have one place they could leak from, and do not.
 */

/** A user as a board row shows them: an avatar hash in place of the email. */
export const toBoardAuthor = ({ id, username, email }: BoardAuthorRecord): BoardAuthor => ({
  id,
  username,
  avatarHash: gravatarHash(email),
});

/** A topic as the list shows it. Its creator is not named while removed from the board. */
export const toBoardTopicRow = ({
  id,
  title,
  category,
  tags,
  accent,
  creator,
  creatorRemovedAt,
  replyCount,
  createdAt,
}: BoardTopicWithCreatorRecord): BoardTopicRow => ({
  id,
  title,
  category,
  tags,
  accent: toBoardAccent(accent),
  creator: creatorRemovedAt === null ? toBoardAuthor(creator) : null,
  replyCount,
  createdAt: createdAt.toISOString(),
});

/** What a message was posted with, as one reader sees it. */
export interface BoardMediaViews {
  attachment: BoardAttachmentView | null;
  pictures: BoardPictureView[];
}

/**
 * A message as its reader is sent it.
 *
 * @param message - A message the reader may see.
 * @param myVote - The reader's own vote on it: 1, -1, or 0 for none.
 * @param media - What was posted with it, as this reader sees it.
 */
export const toBoardMessageView = (
  message: BoardMessageWithAuthorRecord,
  myVote: BoardOwnVote,
  { attachment, pictures }: BoardMediaViews
): BoardMessageView => ({
  id: message.id,
  topicId: message.topicId,
  isDescription: message.isDescription,
  parentId: message.parentId,
  author: toBoardAuthor(message.author),
  hidden: false,
  bodyHtml: message.bodyHtml,
  status: message.archivedAt === null ? message.status : 'ARCHIVED',
  hasLink: message.hasLink,
  upCount: message.upCount,
  downCount: message.downCount,
  myVote,
  replyCount: message.replyCount,
  createdAt: message.createdAt.toISOString(),
  attachment,
  pictures,
});

/** A search result or a queue row: the message, and the title of its topic. */
export const toBoardMessageInTopicView = (
  message: BoardMessageInTopicRecord,
  myVote: BoardOwnVote,
  media: BoardMediaViews
): BoardMessageInTopicView => ({
  ...toBoardMessageView(message, myVote, media),
  topicTitle: message.topic.title,
});

/**
 * A hidden message that other members replied to, as a placeholder: its
 * place in the topic and its reply count, and nothing of its author, its
 * words, its votes, its attachment or its pictures.
 */
export const hiddenBoardMessageView = ({
  id,
  topicId,
  parentId,
  replyCount,
  createdAt,
}: BoardMessageWithAuthorRecord): BoardMessageView => ({
  id,
  topicId,
  // One is never sent hidden: a reader who may not see it is sent none.
  isDescription: false,
  parentId,
  author: null,
  hidden: true,
  bodyHtml: '',
  status: 'APPROVED',
  hasLink: false,
  upCount: 0,
  downCount: 0,
  myVote: 0,
  replyCount,
  createdAt: createdAt.toISOString(),
  attachment: null,
  pictures: [],
});
