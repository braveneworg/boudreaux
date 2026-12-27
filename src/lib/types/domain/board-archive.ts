/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type { BoardTopicPick } from '@/lib/board/board-pick';
import type { BoardMessageStanding } from '@/lib/board/board-see-message';
import type { BoardCategory } from '@/lib/constants/board';

import type { BoardAttachmentRecord } from './board-attachment';
import type { BoardPictureRecord } from './board-picture';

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
