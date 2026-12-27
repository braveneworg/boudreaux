/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Client-safe constants for the message board (ADR-0032): its categories,
 * states and roles, every limit, and how its lists are paged and sorted.
 * Shared by the page (client), the validation schemas and the services
 * (server), so this module carries no `'server-only'` marker.
 */

/** Every category a topic can have, mirroring the schema's list. */
export const BOARD_CATEGORIES = [
  'GENERAL',
  'RECORDS',
  'RELEASES',
  'SHOWS',
  'GEAR',
  'WRITING',
  'ZINES',
  'ART',
  'TRADES',
  'LABEL',
] as const;

export type BoardCategory = (typeof BOARD_CATEGORIES)[number];

/** A stored or sent category read back as one of the board's, or General when it is none of them. */
export const toBoardCategory = (value: string): BoardCategory =>
  BOARD_CATEGORIES.find((category) => category === value) ?? 'GENERAL';

/** Each category with the label its chip and its dropdown option show, in display order. */
export const BOARD_CATEGORY_OPTIONS: ReadonlyArray<{ value: BoardCategory; label: string }> = [
  { value: 'GENERAL', label: 'General' },
  { value: 'RECORDS', label: 'Records' },
  { value: 'RELEASES', label: 'Releases' },
  { value: 'SHOWS', label: 'Shows' },
  { value: 'GEAR', label: 'Gear' },
  { value: 'WRITING', label: 'Writing' },
  { value: 'ZINES', label: 'Zines' },
  { value: 'ART', label: 'Art' },
  { value: 'TRADES', label: 'Trades' },
  { value: 'LABEL', label: 'Label' },
];

/** The label a category's chip shows. */
export const boardCategoryLabel = (category: BoardCategory): string =>
  BOARD_CATEGORY_OPTIONS.find(({ value }) => value === category)?.label ?? category;

/** The categories whose label contains a term someone typed, whatever the case. */
export const boardCategoriesMatching = (term: string): BoardCategory[] => {
  const needle = term.trim().toLowerCase();

  return needle === ''
    ? []
    : BOARD_CATEGORY_OPTIONS.filter(({ label }) => label.toLowerCase().includes(needle)).map(
        ({ value }) => value
      );
};

/** Every state a message can be in, mirroring the schema's list. */
export const BOARD_MESSAGE_STATUSES = ['HELD', 'APPROVED', 'REMOVED'] as const;

export type BoardMessageStatus = (typeof BOARD_MESSAGE_STATUSES)[number];

/** A message's status as its reader is sent it: one a moderator archived says so instead. */
export const BOARD_SHOWN_STATUSES = [...BOARD_MESSAGE_STATUSES, 'ARCHIVED'] as const;

export type BoardShownStatus = (typeof BOARD_SHOWN_STATUSES)[number];

/** A member's role on the board, mirroring the schema's list. An admin is a moderator by their site role. */
export const BOARD_MEMBER_ROLES = ['MEMBER', 'MODERATOR'] as const;

export type BoardMemberRole = (typeof BOARD_MEMBER_ROLES)[number];

/**
 * What a member removed from the board is told wherever they try to take
 * part: on the page, by the services, and by a write its own transaction
 * refuses.
 */
export const BOARD_MEMBER_REMOVED_MESSAGE =
  'You were removed from the message board. You can still read it.';

/**
 * The zine accents a topic's strip can wear, in the order they are given out.
 * Each is a `zine-accent-*` pair in `globals.css`; the strip shows the soft tone.
 */
export const BOARD_ACCENTS = [
  'yellow',
  'pink',
  'cyan',
  'orange',
  'green',
  'orchid',
  'teal',
  'tan',
] as const;

export type BoardAccent = (typeof BOARD_ACCENTS)[number];

/** The accent the next topic wears: the rotation, by how many topics exist. */
export const boardAccentAt = (topicCount: number): BoardAccent =>
  BOARD_ACCENTS[topicCount % BOARD_ACCENTS.length] ?? 'yellow';

/** A stored accent read back as one of the rotation's, or the first when it is none of them. */
export const toBoardAccent = (value: string): BoardAccent =>
  BOARD_ACCENTS.find((accent) => accent === value) ?? 'yellow';

/** How the topic list can be ordered. */
export const BOARD_TOPIC_SORTS = ['trending', 'recent', 'oldest'] as const;

export type BoardTopicSort = (typeof BOARD_TOPIC_SORTS)[number];

/** Each sort with the link text it shows, in display order. */
export const BOARD_TOPIC_SORT_OPTIONS: ReadonlyArray<{ value: BoardTopicSort; label: string }> = [
  { value: 'trending', label: 'Trending' },
  { value: 'recent', label: 'Most recent' },
  { value: 'oldest', label: 'Oldest' },
];

/** Trending counts the replies and votes of this many days. */
export const BOARD_TRENDING_DAYS = 7;

/** The most topics Trending ranks by activity; the rest follow, newest first. */
export const BOARD_TRENDING_CANDIDATES = 200;

/** Topics in one page of the list. */
export const BOARD_TOPIC_PAGE_SIZE = 20;

/** Messages in one page of a topic. */
export const BOARD_MESSAGE_PAGE_SIZE = 30;

/** The most replies one message's thread shows. */
export const BOARD_REPLY_LIMIT = 100;

/** The most messages a search answers. */
export const BOARD_SEARCH_LIMIT = 30;

/** The most announcements the board lists. */
export const BOARD_ANNOUNCEMENT_LIMIT = 30;

/** How many held messages the moderators' queue shows at once, the longest wait first. */
export const BOARD_HELD_LIMIT = 50;

/** The avatars a topic's header stacks before it counts the rest. */
export const BOARD_PARTICIPANT_AVATARS = 5;

export const BOARD_TITLE_MIN = 3;
export const BOARD_TITLE_MAX = 120;
export const BOARD_DESCRIPTION_MAX = 600;
export const BOARD_DESCRIPTION_TOO_LONG = `Keep the description to ${BOARD_DESCRIPTION_MAX} characters.`;
export const BOARD_TAGS_MAX = 5;
export const BOARD_TAG_MAX = 24;

/** The longest message, as the text a reader sees. */
export const BOARD_MESSAGE_MAX = 4000;

/** The longest term a search reads. */
export const BOARD_SEARCH_MAX = 80;

/** How many messages one member may post in a minute. */
export const BOARD_MESSAGES_PER_MINUTE = 10;

/** How many topics one member may start in a day. */
export const BOARD_TOPICS_PER_DAY = 5;

/**
 * How often an open topic asks for new messages, and an open thread for new
 * replies, in milliseconds: what a reader is waiting for.
 */
export const BOARD_REFRESH_MS = 10_000;

/**
 * How often the board asks for what changes around the open topic, in
 * milliseconds: the topic list, the topic's header and the viewer's counts.
 * Slower than the messages, so that readers who share an address stay
 * inside the read limit (`BOARD_READ_LIMIT`).
 */
export const BOARD_AMBIENT_REFRESH_MS = 30_000;

/**
 * How often the board's event stream sends a comment when nothing has
 * changed, in milliseconds. nginx gives the stream ninety seconds between
 * writes (`proxy_read_timeout` in its location), so a quiet stream is not
 * cut and two comments in a row may be late.
 */
export const BOARD_STREAM_HEARTBEAT_MS = 25_000;

/** Where the board's event stream is served. */
export const BOARD_STREAM_PATH = '/api/board/events';

/**
 * How long the board waits before it tries again an event stream the
 * server refused, in milliseconds; each board adds up to as much again of
 * its own, so that the boards a deploy cut off do not all come back in one
 * instant. Long enough for the app to restart, and one request a board
 * while an address is over its limit of open streams.
 */
export const BOARD_STREAM_RETRY_MS = 30_000;

/**
 * How far apart the open boards spread their reads of one change, in
 * milliseconds. Every board hears a change in the same instant; each waits
 * a random part of this before it reads, so a new message shows half a
 * second later on average and a room behind one address does not ask for
 * everything at once.
 */
export const BOARD_STREAM_READ_SPREAD_MS = 1_000;

/**
 * The least time between two reads of the messages that the event stream
 * sets off, in milliseconds. Changes that follow a read inside this gap
 * are read together when it is over. A read puts off the polling of what
 * it read, and counts against the read limit an address shares
 * (`BOARD_READ_LIMIT`): at five seconds a topic that never stops changing
 * has its messages read twelve times a minute where polling alone reads
 * them six. The topic lists are held to their own polling interval
 * (`BOARD_AMBIENT_REFRESH_MS`) and cost nothing more.
 */
export const BOARD_STREAM_READ_GAP_MS = 5_000;

/** A tag as it is stored: lower case, with letters, digits and single hyphens. */
export const normalizeBoardTag = (raw: string): string =>
  raw
    .trim()
    .toLowerCase()
    .replace(/^#+/, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, BOARD_TAG_MAX)
    .replace(/-+$/, '');

/** A vote as it is cast: up or down. */
export type BoardVoteValue = 1 | -1;

/** A reader's own vote on a message: up, down, or 0 for none. */
export type BoardOwnVote = BoardVoteValue | 0;

/** The vote a stored number stands for. Anything but 1 or -1 is no vote. */
export const toBoardOwnVote = (stored: number): BoardOwnVote => {
  if (stored === 1 || stored === -1) {
    return stored;
  }

  return 0;
};
