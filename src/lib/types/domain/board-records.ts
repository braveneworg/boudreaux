/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type { BoardTopicPick } from '@/lib/board/board-pick';
import type {
  BoardAccent,
  BoardMemberRole,
  BoardMessageStatus,
  BoardVoteValue,
} from '@/lib/constants/board';
import type { BoardCategory, StoredBoardCategory } from '@/lib/constants/board-categories';
import type { BoardPictureRef } from '@/lib/types/domain/board-picture';

/**
 * What the message board stores and is asked to store (ADR-0032): the
 * repositories' read models, each held to the stored row by a drift
 * guard, and what the repositories are handed. What a browser is sent is in
 * `board.ts`.
 */

// =============================================================================
// Records (repository read models)
// =============================================================================

/** The scalar fields of a stored board member. */
export interface BoardMemberRecord {
  id: string;
  userId: string;
  role: BoardMemberRole;
  removedAt: Date | null;
  removedBy: string | null;
  announcementsReadAt: Date | null;
  /** When a moderator let them attach video and audio; `null` when none has. */
  attachAllowedAt: Date | null;
  attachAllowedBy: string | null;
  /** When a moderator exempted their attachments from approval; `null` when none has. */
  attachExemptAt: Date | null;
  attachExemptBy: string | null;
  createdAt: Date;
  updatedAt: Date;
}

/** A member with the name a list shows. Never their email. */
export interface BoardMemberWithUserRecord extends BoardMemberRecord {
  user: { username: string | null };
}

/** A member a moderator let attach, with the name a list shows and their site role. */
export interface BoardAttachingMemberRecord extends BoardMemberRecord {
  user: { username: string | null; role: string | null };
}

/**
 * What a board read carries of a user. The email is for the server alone
 * (the avatar hash) and never reaches a client.
 */
export interface BoardAuthorRecord {
  id: string;
  username: string | null;
  email: string;
}

/** The scalar fields of a stored topic. */
export interface BoardTopicRecord {
  id: string;
  creatorId: string;
  title: string;
  /** The plain text of a topic started before descriptions were messages; `''` for any other. */
  description: string;
  /** As it was stored: one the board no longer has, too. */
  category: StoredBoardCategory;
  tags: string[];
  accent: string;
  replyCount: number;
  creatorRemovedAt: Date | null;
  /** When a moderator archived it, and which one. */
  archivedAt: Date | null;
  archivedBy: string | null;
  createdAt: Date;
  updatedAt: Date;
}

/** A topic as a reader is shown it, with its creator. */
export interface BoardTopicWithCreatorRecord extends Omit<BoardTopicRecord, 'category'> {
  category: BoardCategory;
  creator: BoardAuthorRecord;
}

/** The scalar fields of a stored message. */
export interface BoardMessageRecord {
  id: string;
  topicId: string;
  authorId: string;
  parentId: string | null;
  bodyHtml: string;
  bodyText: string;
  hasLink: boolean;
  status: BoardMessageStatus;
  decidedAt: Date | null;
  decidedBy: string | null;
  hiddenAt: Date | null;
  /** When a moderator archived it by itself, and which one. */
  archivedAt: Date | null;
  archivedBy: string | null;
  /** When it was archived with the thread it replies in. */
  threadArchivedAt: Date | null;
  /** When it was archived with its topic. */
  topicArchivedAt: Date | null;
  upCount: number;
  downCount: number;
  replyCount: number;
  /** Whether it is its topic's description, which is shown under its title and no list does. */
  isDescription: boolean;
  createdAt: Date;
  updatedAt: Date;
}

/** A message with its author. */
export interface BoardMessageWithAuthorRecord extends BoardMessageRecord {
  author: BoardAuthorRecord;
}

/** A message with its author and the title of the topic it is in: a search or queue row. */
export interface BoardMessageInTopicRecord extends BoardMessageWithAuthorRecord {
  topic: { title: string };
}

/** A topic's description as it was stored, with the topic it was stored with. */
export interface BoardDescriptionWithTopicRecord extends BoardMessageWithAuthorRecord {
  topic: BoardTopicWithCreatorRecord;
}

/** One user's vote on one message, as a read needs it. */
export interface BoardVoteRecord {
  messageId: string;
  value: number;
}

// =============================================================================
// Inputs
// =============================================================================

/** What the repository stores for a new topic. */
export interface CreateBoardTopicData {
  creatorId: string;
  title: string;
  description: string;
  category: BoardCategory;
  tags: string[];
  accent: BoardAccent;
}

/** What the repository stores for a new message. */
export interface CreateBoardMessageData {
  topicId: string;
  authorId: string;
  parentId: string | null;
  bodyHtml: string;
  bodyText: string;
  hasLink: boolean;
  status: BoardMessageStatus;
}

/** What a new topic's description is stored from: a message of the topic's creator. */
export interface NewBoardDescription extends Omit<
  CreateBoardMessageData,
  'topicId' | 'authorId' | 'parentId'
> {
  /** The creator's draft to post with it; `null` for none. */
  attachmentId: string | null;
  /** The creator's pictures its body holds. */
  pictures: readonly BoardPictureRef[];
}

/** One run of listed topics in date order, as the repository is asked for it. */
export interface BoardTopicRunQuery {
  newestFirst: boolean;
  skip: number;
  take: number;
  search?: string;
  /** Topics already placed ahead of this run: the trending ones. */
  excludeIds?: string[];
}

/** A page of the topics with one tag, or in one category. */
export interface BoardTopicPickQuery {
  pick: BoardTopicPick;
  skip: number;
  take: number;
  search?: string;
}

/** How much went on in a topic over a period: its public messages, or its votes. */
export interface BoardTopicActivity {
  topicId: string;
  count: number;
}

/** A moderator's decision on a held message. */
export interface BoardMessageDecision {
  status: 'APPROVED' | 'REMOVED';
  decidedBy: string;
  decidedAt: Date;
}

/** What a search for words looks for: the words, and who and which topics they also name. */
export interface BoardMessageTerm {
  /** Read against each message's own words. */
  text: string;
  /** The members whose username holds the words. */
  authorIds: string[];
  /** The topics the words are about: by title, tag or category. */
  topicIds: string[];
}

/** What the message search looks for: words, or everything one member wrote. */
export type BoardMessageMatch = BoardMessageTerm | { authorId: string };

/** What a search found: how many messages match, and the first of them. */
export interface BoardMessagesFound {
  total: number;
  rows: BoardMessageInTopicRecord[];
}

/** Who is reading messages, as far as what they may see goes. A guest is `null`. */
export interface BoardMessageReader {
  id: string;
  isModerator: boolean;
}

/** One vote to cast. Casting the vote a member already holds takes it back. */
export interface CastBoardVoteData {
  messageId: string;
  topicId: string;
  userId: string;
  value: BoardVoteValue;
}
