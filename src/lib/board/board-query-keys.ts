/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import type { BoardTopicPick } from '@/lib/board/board-pick';

/** The root of every board key: invalidate it to refresh the whole board. */
const all = ['board'] as const;

/**
 * The message board's TanStack Query keys, reached as `queryKeys.board`.
 * Each family of lists has a key of its own that the list keys begin with,
 * so every list of the family can be read again at once.
 */
export const boardQueryKeys = {
  all,
  /** Who is looking, and the counts their page shows. */
  viewer: () => [...all, 'viewer'] as const,
  /** Every topic list, whatever its order and search. */
  topicLists: () => [...all, 'topics'] as const,
  /** One topic list, by its order, normalised search, and the tag or category it is narrowed to. */
  topics: (sort: string, search = '', pick: BoardTopicPick | null = null) =>
    [
      ...boardQueryKeys.topicLists(),
      sort,
      search.trim().toLowerCase(),
      ...(pick === null ? [] : [pick.kind, pick.value]),
    ] as const,
  /** Every topic that has been opened: what heads each of them. */
  openTopics: () => [...all, 'topic'] as const,
  /** An open topic's header, with what it is for. */
  topic: (id: string) => [...boardQueryKeys.openTopics(), id] as const,
  /** Every topic's messages: whichever topic is open. */
  messageLists: () => [...all, 'messages'] as const,
  /** A topic's messages, a page at a time. */
  messages: (topicId: string) => [...boardQueryKeys.messageLists(), topicId] as const,
  /** Every thread's replies: whichever threads are open. */
  replyLists: () => [...all, 'replies'] as const,
  /** The replies under one message. */
  replies: (messageId: string) => [...boardQueryKeys.replyLists(), messageId] as const,
  /** The message search, by normalised term. */
  messageSearch: (term: string) => [...all, 'messageSearch', term.trim().toLowerCase()] as const,
  /** The announcements, with which are unread to the viewer. */
  announcements: () => [...all, 'announcements'] as const,
  /** A moderator's queue of messages awaiting approval. */
  held: () => [...all, 'held'] as const,
  /** What moderators archived, by normalised search. */
  archive: (search: string) => [...all, 'archive', search.trim().toLowerCase()] as const,
  /** The tags and categories moderators archived. */
  archivedPicks: () => [...all, 'archivedPicks'] as const,
  /** The members a moderator let attach video and audio. */
  attaching: () => [...all, 'attaching'] as const,
  /** The viewer's draft: the file they uploaded and have not posted. */
  draftAttachment: () => [...all, 'draftAttachment'] as const,
  /** Where a picture the viewer uploaded and has not posted stands. */
  picture: (id: string) => [...all, 'picture', id] as const,
};
