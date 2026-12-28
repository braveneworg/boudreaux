/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { boardPickParams, readBoardPick } from '@/lib/board/board-pick';
import type { BoardTopicPick } from '@/lib/board/board-pick';
import { isValidObjectId } from '@/lib/utils/validation/object-id';

/**
 * Where a reader is on the message board, as its address says it (ADR-0032).
 * The board is one page; what is open on it lives in the query string, so a
 * topic can be linked to, and Back returns to what was open before.
 * Imported by client components, so it must stay free of `server-only`.
 */

/** The message board's page. */
export const BOARD_PATH = '/community';

/** Where a moderator finds and restores what was deleted from the board. */
export const BOARD_ARCHIVE_PATH = `${BOARD_PATH}/archive`;

/**
 * Where an admin sees who has been reported for abuse, and removes them
 * from the board. The email and the text message an admin gets about a
 * report lead here.
 */
export const BOARD_REPORTED_MEMBERS_PATH = '/admin/community/reported-members';

/** Where a moderator sees who was removed from the board, and lets them back. */
export const BOARD_REMOVED_MEMBERS_PATH = `${BOARD_PATH}/removed-members`;

/** The admin screen that lists the board's moderators and removed members. */
export const BOARD_MODERATORS_PATH = '/admin/community/moderators';

/** The files of an attachment a reader can ask for: its re-encoded copy, and a video's frame. */
export const BOARD_ATTACHMENT_PARTS = ['copy', 'poster'] as const;

export type BoardAttachmentPart = (typeof BOARD_ATTACHMENT_PARTS)[number];

/**
 * Where an attachment that is not public plays from: an address that asks
 * who is reading and sends them on to a short-lived link. It stays the same
 * from one read of the board to the next, so a player is not reloaded.
 */
export const boardAttachmentFilePath = (attachmentId: string, part: BoardAttachmentPart): string =>
  `/api/board/attachments/${attachmentId}/file?part=${part}`;

/** The files of a picture a reader can ask for: its re-encoded copy, and a narrower one. */
export const BOARD_PICTURE_PARTS = ['copy', 'card'] as const;

export type BoardPicturePart = (typeof BOARD_PICTURE_PARTS)[number];

/** Where a picture's routes sit: where it stands, its files, and its re-encode's callbacks. */
export const boardPicturePath = (pictureId: string): string => `/api/board/pictures/${pictureId}`;

/**
 * Where a picture that is not public is read from, as
 * {@link boardAttachmentFilePath} is for an attachment. It answers its
 * author before the picture is posted too, for the editor to show it.
 */
export const boardPictureFilePath = (pictureId: string, part: BoardPicturePart): string =>
  `${boardPicturePath(pictureId)}/file?part=${part}`;

/** What the board shows in place of a topic. */
export const BOARD_VIEWS = ['announcements', 'held', 'attaching', 'search'] as const;

export type BoardView = (typeof BOARD_VIEWS)[number];

export interface BoardLocation {
  /** The open topic, or `null`. Kept under a view, to go back to. */
  topicId: string | null;
  /** The view shown in place of the topic, or `null` for the topic itself. */
  view: BoardView | null;
  /** The message search's term: set in the search view only. */
  q: string;
  /** The tag or category the topic list is narrowed to, or `null` for every topic. */
  pick: BoardTopicPick | null;
  /**
   * Whether a screen with room for one column shows the topic list although
   * a topic or a view is open: a tag pressed in a topic leads to the list,
   * and where both fit the topic stays open beside it.
   */
  listFirst: boolean;
}

/** What the address says for {@link BoardLocation.listFirst}. */
const LIST_FIRST = 'first';

/** What is open, as query parameters. The search term goes with the search view only. */
const openParams = ({
  topicId,
  view,
  q,
}: Partial<Pick<BoardLocation, 'topicId' | 'view' | 'q'>>): Record<string, string> => ({
  ...(topicId && { topic: topicId }),
  ...(view && { view }),
  ...(view === 'search' && q && { q }),
});

/**
 * The address of a place on the board.
 *
 * @param location - Any part of a place. The search term is written for the
 * search view only, and that the list comes first only where something else
 * is open.
 */
export const boardHref = ({
  topicId,
  view,
  q,
  pick = null,
  listFirst = false,
}: Partial<BoardLocation> = {}): string => {
  const open = openParams({ topicId, view, q });
  const overWhatIsOpen = listFirst && Object.keys(open).length > 0;
  const query = new URLSearchParams({
    ...open,
    ...boardPickParams(pick),
    ...(overWhatIsOpen && { list: LIST_FIRST }),
  }).toString();

  return query === '' ? BOARD_PATH : `${BOARD_PATH}?${query}`;
};

/**
 * Read a query string as a place on the board. Nothing here is trusted: a
 * topic no id can be is no topic, a view the board does not have is no view,
 * a search with no term is no search, and the pick is read by `readBoardPick`.
 */
export const readBoardLocation = (params: {
  get: (name: string) => string | null;
}): BoardLocation => {
  const topic = params.get('topic') ?? '';
  const q = (params.get('q') ?? '').trim();
  const named = BOARD_VIEWS.find((known) => known === params.get('view')) ?? null;
  const view = named === 'search' && q === '' ? null : named;

  return {
    topicId: isValidObjectId(topic) ? topic : null,
    view,
    q: view === 'search' ? q : '',
    pick: readBoardPick(params),
    listFirst: params.get('list') === LIST_FIRST,
  };
};

/** Whether a screen with room for one column shows the topic list here. */
export const isBoardAtList = ({
  topicId,
  view,
  listFirst,
}: Pick<BoardLocation, 'topicId' | 'view' | 'listFirst'>): boolean =>
  listFirst || (topicId === null && view === null);

/**
 * The topic on screen: the one the address names, or the first of
 * the list the board opens on when it names none. No topic under a view,
 * which takes the topic's place, and none when that list is empty. The
 * server reads the topic this names and the page shows it, so both ask here.
 *
 * @param location - Where the address says the reader is.
 * @param defaultTopicId - The first topic of the list the board opens on.
 */
export const boardShownTopicId = (
  { topicId, view }: Pick<BoardLocation, 'topicId' | 'view'>,
  defaultTopicId: string | null
): string | null => (view === null ? (topicId ?? defaultTopicId) : null);
