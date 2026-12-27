/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type { BoardTopicPick } from '@/lib/board/board-pick';
import type {
  BoardAccent,
  BoardMemberRole,
  BoardShownStatus,
  BoardOwnVote,
  BoardTopicSort,
} from '@/lib/constants/board';
import type { BoardAttaches } from '@/lib/constants/board-attachments';
import type { BoardCategory } from '@/lib/constants/board-categories';
import type { BoardAttachmentView } from '@/lib/types/domain/board-attachment';
import type { BoardPictureView } from '@/lib/types/domain/board-picture';
import type { DataErrorCode } from '@/lib/types/domain/errors';

/**
 * What the message board shows and is asked (ADR-0032): who is looking, the
 * views a browser is sent, and what a Server Action answers. A view holds
 * an avatar hash, never an email, and dates as ISO strings. The
 * repositories' read models and inputs are in `board-records.ts`.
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
  /** Whether they may attach video and audio to a message, and whether it is then held. */
  attaches: BoardAttaches;
}

/** What the page is told about its viewer, with the counts their rows show. */
export interface BoardViewerState {
  viewer: BoardViewer | null;
  /** Announcements sent since they last opened the announcements; 0 for a guest. */
  unreadAnnouncements: number;
  /** Messages awaiting approval; 0 for anyone but a moderator. */
  heldMessages: number;
  /** The categories a new topic may not have, as a moderator archived them; none for a guest. */
  archivedCategories: BoardCategory[];
}

// =============================================================================
// What the page asks for
// =============================================================================

/** One page of the topic list, as the page asks for it. */
export interface BoardTopicListQuery {
  sort: BoardTopicSort;
  skip: number;
  take: number;
  /** A term read against the title, the category, the tags and the creator's username. */
  search?: string;
  /** The one tag or category to list the topics of. It brings its own order, and `sort` is not read. */
  pick?: BoardTopicPick;
}

/** A message's votes after one was cast, and the caster's own. */
export interface BoardVoteOutcome {
  upCount: number;
  downCount: number;
  myVote: BoardOwnVote;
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
  /** Its tags, in the order its creator gave them. */
  tags: string[];
  accent: BoardAccent;
  creator: BoardAuthor | null;
  replyCount: number;
  createdAt: string;
}

/** An open topic: its row, plus what the header shows. */
export interface BoardTopicView extends BoardTopicRow {
  /** The plain text of a topic started before descriptions were messages; `''` for any other. */
  description: string;
  /**
   * What its creator wrote about it, as this reader may see it. `null` when
   * they wrote nothing, and for a reader who may not see it.
   */
  descriptionMessage: BoardMessageView | null;
  /** The first few people who posted in it, for the avatar stack. */
  participants: BoardAuthor[];
  participantCount: number;
}

/** A message as its reader may see it. */
export interface BoardMessageView {
  id: string;
  topicId: string;
  /** Whether it is what its topic's creator wrote about it, which the topic's list leaves out. */
  isDescription: boolean;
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
  status: BoardShownStatus;
  hasLink: boolean;
  upCount: number;
  downCount: number;
  /** The reader's own vote: 1, -1, or 0 for none. */
  myVote: BoardOwnVote;
  replyCount: number;
  createdAt: string;
  /** The video or audio posted with it; `null` for none, and on a hidden message. */
  attachment: BoardAttachmentView | null;
  /** The pictures its body names; none on a hidden message. */
  pictures: BoardPictureView[];
}

/** A message with the topic it is in: a search result or a row of the moderators' queue. */
export interface BoardMessageInTopicView extends BoardMessageView {
  topicTitle: string;
}

/** A message a search found: with its words as plain text, to show a few of them. */
export interface BoardMessageMatchView extends BoardMessageInTopicView {
  bodyText: string;
}

/** What a search answers: how many messages match, and the first of them. */
export interface BoardMessageSearchView {
  total: number;
  rows: BoardMessageMatchView[];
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

/** A member a moderator let attach video and audio, as the moderators' list shows them. */
export interface BoardAttachingRow {
  userId: string;
  username: string | null;
  /** An admin exempted their attachments from approval. */
  exempt: boolean;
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
      /** Set when it was refused for a word the language filter blocks. */
      blockedLanguage?: true;
    };
