/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type { BoardTopicPick } from '@/lib/board/board-pick';
import type { BoardMessageStanding } from '@/lib/board/board-see-message';
import type { BoardCategory } from '@/lib/constants/board-categories';

import type { BoardAuthor } from './board';
import type { BoardAttachmentRecord } from './board-attachment';
import type { BoardPictureRecord } from './board-picture';
import type { BoardAuthorRecord } from './board-records';

/** What of a conversation a moderator archives: a topic, or a message with its replies. */
export interface BoardArchiveTarget {
  kind: 'topic' | 'message';
  id: string;
}

/** What a moderator archives and restores, and an admin deletes for good. */
export type BoardArchiveSubject = BoardArchiveTarget | BoardTopicPick;

/** What messages deleted for good were posted with, whose files are still to delete. */
export interface DeletedBoardMedia {
  attachments: BoardAttachmentRecord[];
  pictures: BoardPictureRecord[];
}

/** A message of a target, with what says whether anyone may see it. */
export interface ArchivableMessage extends BoardMessageStanding {
  id: string;
}

/** A topic tag or topic category a moderator archived, as it is stored. */
export interface BoardArchivedPickRecord {
  id: string;
  kind: 'tag' | 'category';
  value: string;
  archivedAt: Date;
  archivedBy: string;
  /** When an admin deleted it for good, after which it cannot be restored. */
  deletedAt: Date | null;
}

/** The tags and categories no reader is shown, while a moderator has them archived. */
export interface ArchivedBoardPicks {
  tags: readonly string[];
  categories: readonly BoardCategory[];
}

/** Which page of the archive to read, and what it is searched for: everything, when empty. */
export interface BoardArchiveSearch {
  search: string;
  skip: number;
  take: number;
}

/** When something was archived, and the username of who did: `null` when that account is gone. */
interface ArchivedStamp {
  archivedAt: Date;
  archivedBy: string | null;
}

/** An archived topic, as the archive lists it, with who started it. */
export interface ArchivedTopicRecord extends ArchivedStamp {
  kind: 'topic';
  id: string;
  title: string;
  author: BoardAuthorRecord;
}

/** A thread or a reply a moderator archived by itself, with who wrote it. */
export interface ArchivedMessageRecord extends ArchivedStamp {
  kind: 'message';
  id: string;
  topicTitle: string;
  bodyText: string;
  isReply: boolean;
  /** What it is in that is archived too, so that restoring it alone does not show it. */
  archivedWithin: 'topic' | 'thread' | null;
  author: BoardAuthorRecord;
}

export type ArchivedContentRecord = ArchivedTopicRecord | ArchivedMessageRecord;

/** An archived tag or category that can be restored. */
export interface ArchivedPickRecord extends ArchivedStamp {
  pick: BoardTopicPick;
}

/** A record as a browser is sent it: its date as text, and its author without their email. */
type Sent<T extends ArchivedStamp> = Omit<T, 'archivedAt' | 'author'> & { archivedAt: string };

export type ArchivedTopicRow = Sent<ArchivedTopicRecord> & { author: BoardAuthor };
export type ArchivedMessageRow = Sent<ArchivedMessageRecord> & { author: BoardAuthor };
export type ArchivedContentRow = ArchivedTopicRow | ArchivedMessageRow;
export type ArchivedPickRow = Sent<ArchivedPickRecord>;

/** One page of the archive, and where the next one starts: `null` when this is the last. */
export interface BoardArchivePage {
  rows: ArchivedContentRow[];
  nextSkip: number | null;
}
