/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { z } from 'zod';

import type { BoardTopicPick } from '@/lib/board/board-pick';
import { boardUserKeyOf } from '@/lib/board/board-user-key';
import {
  BOARD_DESCRIPTION_TOO_LONG,
  BOARD_SEARCH_MAX,
  BOARD_TAG_MAX,
  BOARD_TAGS_MAX,
  BOARD_TITLE_MAX,
  BOARD_TITLE_MIN,
  BOARD_TOPIC_PAGE_SIZE,
  BOARD_TOPIC_SORTS,
  normalizeBoardTag,
} from '@/lib/constants/board';
import {
  BOARD_CATEGORIES,
  STORED_BOARD_CATEGORIES,
  toBoardCategory,
} from '@/lib/constants/board-categories';
import type { BoardCategory } from '@/lib/constants/board-categories';

import { emailAddress } from './email-address';
import { objectId, username } from './primitives';

/**
 * What the message board reads from outside (ADR-0032): the query strings of
 * its routes and the arguments of its Server Actions. Imported by client
 * forms, so it must stay free of `server-only` modules. The shapes its
 * routes answer with are in `board-wire-schema.ts`.
 */

/** The furthest a list may be paged; far past anything a reader scrolls to. */
const MAX_SKIP = 100_000;

/**
 * The longest body a Server Action reads. The limit a member sees counts
 * the text (`BOARD_MESSAGE_MAX`), which the service checks after
 * sanitizing; this one only bounds the markup the sanitizer is handed.
 */
export const BOARD_BODY_HTML_MAX = 40_000;

/** A typed tag before it is tidied: room for the `#` and spaces a member may type. */
export const RAW_TAG_MAX = BOARD_TAG_MAX * 2;

/** The pick two checked parameters name: at most one of them is set. */
const pickOf = (tag?: string, category?: BoardCategory): BoardTopicPick | undefined => {
  if (tag !== undefined) {
    return { kind: 'tag', value: tag };
  }

  return category && { kind: 'category', value: category };
};

/** Which page of a list to read, as its query string says it. */
export const boardPageShape = {
  skip: z.coerce.number().int().min(0).max(MAX_SKIP).default(0),
  take: z.coerce
    .number()
    .int()
    .min(1)
    .max(BOARD_TOPIC_PAGE_SIZE * 2)
    .default(BOARD_TOPIC_PAGE_SIZE),
  search: z.string().trim().max(BOARD_SEARCH_MAX).default(''),
};

/**
 * The query string of `GET /api/board/topics`. Every value arrives as text;
 * an absent one takes its default, and an empty `search` means no narrowing.
 * `tag` and `category` are read as one pick, so a request names one or the
 * other. A name that is neither is refused: read as no pick it would answer
 * every topic to a reader who asked for a few.
 */
export const boardTopicListQuerySchema = z
  .object({
    sort: z.enum(BOARD_TOPIC_SORTS).default('trending'),
    ...boardPageShape,
    tag: z
      .string()
      .max(RAW_TAG_MAX)
      .transform(normalizeBoardTag)
      .pipe(z.string().min(1))
      .optional(),
    // A page left open while a category is retired still asks for it: its topics are General's.
    category: z
      .string()
      .toUpperCase()
      .pipe(z.enum(STORED_BOARD_CATEGORIES).transform(toBoardCategory))
      .optional(),
  })
  .refine(({ tag, category }) => tag === undefined || category === undefined, {
    message: 'Name a tag or a category, not both',
  })
  .transform(({ tag, category, ...list }) => ({ ...list, pick: pickOf(tag, category) }));

/**
 * The query string of `GET /api/board/messages`: a topic, and optionally the
 * cursor a page left, as the moment and id of its oldest message. Half a
 * cursor is refused: a page that guessed the other half would repeat or
 * drop messages.
 */
export const boardMessagePageQuerySchema = z
  .object({
    topic: objectId,
    at: z.iso.datetime().optional(),
    id: objectId.optional(),
  })
  .refine(({ at, id }) => (at === undefined) === (id === undefined), {
    message: 'A cursor needs both its moment and its id',
  });

/** The query string of `GET /api/board/messages/search`. */
export const boardMessageSearchQuerySchema = z.object({
  q: z.string().trim().min(1).max(BOARD_SEARCH_MAX),
});

/**
 * What a member fills in to start a topic. Each message is shown under its
 * field. `attachmentId` names their draft to post with the description.
 */
export const createBoardTopicInputSchema = z.object({
  title: z
    .string()
    .trim()
    .min(BOARD_TITLE_MIN, `Give the topic a title of at least ${BOARD_TITLE_MIN} characters.`)
    .max(BOARD_TITLE_MAX, `Keep the title to ${BOARD_TITLE_MAX} characters.`),
  // What the editor holds, as HTML: the service counts its text after sanitizing.
  description: z.string().max(BOARD_BODY_HTML_MAX, BOARD_DESCRIPTION_TOO_LONG),
  category: z.enum(BOARD_CATEGORIES, 'Choose a category.'),
  tags: z.array(z.string().trim().max(RAW_TAG_MAX)).max(BOARD_TAGS_MAX, {
    message: `Add up to ${BOARD_TAGS_MAX} tags.`,
  }),
  attachmentId: objectId.nullable().default(null),
});

/** The tags a member typed on one line, separated by commas, as the list the action takes. */
export const splitBoardTags = (raw: string): string[] =>
  raw
    .split(',')
    .map((tag) => tag.trim())
    .filter((tag) => tag !== '');

/**
 * The topic form as it is typed: the action's input, with the tags as one
 * line of text. The same rules and the same messages, so the form refuses
 * what the action would.
 */
export const boardTopicFormSchema = createBoardTopicInputSchema
  .omit({ attachmentId: true })
  .extend({
    tags: z.string().refine((raw) => splitBoardTags(raw).length <= BOARD_TAGS_MAX, {
      message: `Add up to ${BOARD_TAGS_MAX} tags.`,
    }),
  });

/**
 * A message to post. `parentId` names the message a reply is under, and
 * `attachmentId` the author's draft to post with it.
 */
export const postBoardMessageInputSchema = z.object({
  topicId: objectId,
  parentId: objectId.nullable(),
  bodyHtml: z.string().min(1).max(BOARD_BODY_HTML_MAX),
  attachmentId: objectId.nullable().default(null),
});

/** A vote to cast: up or down. Casting the vote already held takes it back. */
export const boardVoteInputSchema = z.object({
  messageId: objectId,
  value: z.union([z.literal(1), z.literal(-1)]),
});

/** A moderator's decision on a held message. */
export const boardDecisionInputSchema = z.object({
  messageId: objectId,
  status: z.enum(['APPROVED', 'REMOVED']),
});

/** The approved message whose author a moderator makes a super user. */
export const boardSuperUserInputSchema = z.object({ messageId: objectId });

/** The member a moderator removes from the board, or an admin lets back. */
export const boardMemberInputSchema = z.object({ userId: objectId });

/**
 * Name a user by username: the one whose moderator role an admin grants or
 * removes, or whom a moderator lets attach.
 */
export const boardUsernameInputSchema = z.object({
  username: z.string().trim().pipe(username),
});

/**
 * Name the user an admin makes a moderator, by their email or their
 * username, as one text. It is read into the key that names them.
 */
export const boardModeratorGrantInputSchema = z.object({
  emailOrUsername: z
    .string()
    .trim()
    .pipe(z.union([emailAddress, username], 'Enter an email address or a username.'))
    .transform(boardUserKeyOf),
});

/** Name the member whose attachments an admin exempts from approval, or stops exempting. */
export const boardAttachExemptInputSchema = boardUsernameInputSchema.extend({
  exempt: z.boolean(),
});

export type CreateBoardTopicInput = z.infer<typeof createBoardTopicInputSchema>;
/** A topic as the page asks for it: with the draft only when there is one. */
export type CreateBoardTopicRequest = z.input<typeof createBoardTopicInputSchema>;
export type BoardTopicFormValues = z.infer<typeof boardTopicFormSchema>;
export type PostBoardMessageInput = z.infer<typeof postBoardMessageInputSchema>;
/** What the composer sends: a message with no draft need not say so. */
export type PostBoardMessageRequest = z.input<typeof postBoardMessageInputSchema>;
export type BoardVoteInput = z.infer<typeof boardVoteInputSchema>;
export type BoardSuperUserInput = z.infer<typeof boardSuperUserInputSchema>;
export type BoardDecisionInput = z.infer<typeof boardDecisionInputSchema>;
