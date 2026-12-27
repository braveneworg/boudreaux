/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type { BoardMessageReader } from '@/lib/types/domain/board-records';

/** The fields {@link canSeeBoardMessage} reads from a loaded message. */
export interface BoardMessageStanding {
  authorId: string;
  status: string;
  hiddenAt: Date | null;
  archivedAt: Date | null;
  threadArchivedAt: Date | null;
  topicArchivedAt: Date | null;
}

/** What nothing has hidden or archived holds: a message as it is stored. */
export const NOTHING_HIDES_IT = {
  hiddenAt: null,
  archivedAt: null,
  threadArchivedAt: null,
  topicArchivedAt: null,
} as const;

/**
 * Whether a reader may see a loaded message (ADR-0032). Everyone sees a
 * public one. A signed-in reader also sees their own while it is held, and
 * after a moderator removed it. A moderator also sees everyone's held ones.
 * One a moderator archived by itself is left to its author alone. One hidden
 * with its author's removal, or archived with its thread or topic, is seen
 * by nobody, its author included.
 *
 * It is a rule about a message already read, and touches no database. The
 * repositories' filter `boardMessagesVisibleTo`
 * (`repositories/_internal/board-message-filter.ts`) is the same rule as a
 * query, and `board-message-filter.contract.spec.ts` proves the two agree.
 *
 * @param viewer - The reader; `null` for a guest.
 */
export const canSeeBoardMessage = (
  {
    authorId,
    status,
    hiddenAt,
    archivedAt,
    threadArchivedAt,
    topicArchivedAt,
  }: BoardMessageStanding,
  viewer: BoardMessageReader | null
): boolean => {
  if ([hiddenAt, threadArchivedAt, topicArchivedAt].some((at) => at !== null)) {
    return false;
  }

  if (archivedAt !== null) {
    return viewer?.id === authorId;
  }

  if (status === 'APPROVED') {
    return true;
  }

  if (viewer === null) {
    return false;
  }

  return viewer.id === authorId || (status === 'HELD' && viewer.isModerator);
};

/**
 * Whether a loaded message is public: anyone may see it, a guest included.
 * It asks {@link canSeeBoardMessage} for a guest, so the two cannot
 * disagree. An attachment's files are on the CDN only while its message is
 * public (ADR-0034).
 */
export const isBoardMessagePublic = (message: BoardMessageStanding): boolean =>
  canSeeBoardMessage(message, null);
