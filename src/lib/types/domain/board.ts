/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type {
  BoardAccent,
  BoardCategory,
  BoardMemberRole,
  BoardMessageStatus,
  BoardTopicSort,
} from '@/lib/constants/board';
import type { DataErrorCode } from '@/lib/types/domain/errors';

/**
 * Domain types for the message board (ADR-0031). The record types are the
 * repositories' read models, each bound to its Prisma `select` by a drift
 * guard. The view types are what a browser is sent: they hold an avatar
 * hash, never an email, and dates as ISO strings.
 */

// =============================================================================
// Who is looking
// =============================================================================

/** A signed-in user as the board sees them. A guest is `null`. */
export interface BoardViewer {
  id: string;
  username: string | null;
  /** An admin, by their site role. */
  isAdmin: boolean;
  /** May approve, remove and kick: an admin, or a member with the moderator role. */
  isModerator: boolean;
  /** A moderator removed them from the board: they read, and take no part. */
  isRemoved: boolean;
}

/** What the page is told about its viewer, with the counts their rows show. */
export interface BoardViewerState {
  viewer: BoardViewer | null;
  /** Announcements sent since they last opened the announcements; 0 for a guest. */
  unreadAnnouncements: number;
  /** Messages awaiting approval; 0 for anyone but a moderator. */
  heldMessages: number;
  /** Whether images can be attached at all (the upload pipeline is configured). */
  canAttachImages: boolean;
}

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
  createdAt: Date;
  updatedAt: Date;
}

/** A member with the name an admin's list shows. Never their email. */
export interface BoardMemberWithUserRecord extends BoardMemberRecord {
  user: { username: string | null };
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
  description: string;
  category: BoardCategory;
  tags: string[];
  accent: string;
  replyCount: number;
  creatorRemovedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

/** A topic with its creator. */
export interface BoardTopicWithCreatorRecord extends BoardTopicRecord {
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
  upCount: number;
  downCount: number;
  replyCount: number;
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

/** One page of the topic list, as the page asks for it. */
export interface BoardTopicListQuery {
  sort: BoardTopicSort;
  skip: number;
  take: number;
  /** A term read against the title, the category, the tags and the creator's username. */
  search?: string;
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

/** What the message search looks for: words in the text, or everything one member wrote. */
export type BoardMessageMatch = { text: string } | { authorId: string };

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
  value: 1 | -1;
}

/** A message's votes after one was cast, and the caster's own. */
export interface BoardVoteOutcome {
  upCount: number;
  downCount: number;
  myVote: number;
}

/** Where a page of messages starts: just before this message, oldest side. */
export interface BoardMessageCursor {
  at: string;
  id: string;
}

// =============================================================================
// Views (what a browser is sent)
// =============================================================================

/** A member as a row shows them. Safe for any reader. */
export interface BoardAuthor {
  id: string;
  username: string | null;
  avatarHash: string;
}

/** A topic as the list shows it. `creator` is `null` while they are removed from the board. */
export interface BoardTopicRow {
  id: string;
  title: string;
  category: BoardCategory;
  accent: BoardAccent;
  creator: BoardAuthor | null;
  replyCount: number;
  createdAt: string;
}

/** An open topic: its row, plus what the header shows. */
export interface BoardTopicView extends BoardTopicRow {
  description: string;
  tags: string[];
  /** The first few people who posted in it, for the avatar stack. */
  participants: BoardAuthor[];
  participantCount: number;
}

/** A message as its reader may see it. */
export interface BoardMessageView {
  id: string;
  topicId: string;
  parentId: string | null;
  /** `null` on a hidden message. */
  author: BoardAuthor | null;
  /**
   * The message is hidden because its author was removed from the board. It
   * is sent only when other members' replies sit under it, as a placeholder
   * with no author and no words.
   */
  hidden: boolean;
  bodyHtml: string;
  status: BoardMessageStatus;
  hasLink: boolean;
  upCount: number;
  downCount: number;
  /** The reader's own vote: 1, -1, or 0 for none. */
  myVote: number;
  replyCount: number;
  createdAt: string;
}

/** A message with the topic it is in: a search result or a row of the moderators' queue. */
export interface BoardMessageInTopicView extends BoardMessageView {
  topicTitle: string;
}

/** One page of the topic list. */
export interface BoardTopicPage {
  rows: BoardTopicRow[];
  nextSkip: number | null;
}

/** One page of a topic's messages, oldest first, with where the page before it starts. */
export interface BoardMessagePage {
  rows: BoardMessageView[];
  before: BoardMessageCursor | null;
}

/** An announcement as the board lists it: the text an admin sent, without the SMS opt-out line. */
export interface BoardAnnouncement {
  id: string;
  message: string;
  sentAt: string;
  /** Sent since the reader last opened the announcements. */
  unread: boolean;
}

/** A moderator or a removed member, as the admin's screen lists them. */
export interface BoardMemberRow {
  userId: string;
  username: string | null;
  role: BoardMemberRole;
  removedAt: string | null;
}

// =============================================================================
// Action results
// =============================================================================

/** What every board Server Action answers. */
export type BoardActionResult<T = undefined> =
  | { success: true; data: T }
  | {
      success: false;
      error: string;
      code: DataErrorCode | 'UNAUTHENTICATED' | 'BANNED' | 'FORBIDDEN';
      fieldErrors?: Record<string, string[]>;
    };
