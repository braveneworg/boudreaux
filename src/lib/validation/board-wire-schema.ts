/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { z } from 'zod';

import { BOARD_ACCENTS, BOARD_SHOWN_STATUSES } from '@/lib/constants/board';
import { BOARD_ATTACHES, BOARD_ATTACHMENT_KINDS } from '@/lib/constants/board-attachments';
import { BOARD_CATEGORIES, toBoardCategory } from '@/lib/constants/board-categories';
import type {
  BoardAnnouncement,
  BoardAttachingRow,
  BoardAuthor,
  BoardMessageInTopicView,
  BoardMessageSearchView,
  BoardMessagePage,
  BoardMessageView,
  BoardTopicPage,
  BoardTopicRow,
  BoardTopicView,
  BoardViewerState,
} from '@/lib/types/domain/board';
import type { BoardAttachmentView, BoardDraftState } from '@/lib/types/domain/board-attachment';
import type { BoardPictureUploadState, BoardPictureView } from '@/lib/types/domain/board-picture';
import { attachmentProgressSchema } from '@/lib/validation/board-attachment-schema';

/**
 * What the message board's routes answer with (ADR-0032), as the client
 * hooks validate it. Each schema is tied to its domain type, so a field
 * added to a view and not to its schema fails `pnpm run typecheck`.
 * Imported by client hooks, so it must stay free of `server-only` modules.
 */

export const boardAuthorSchema = z.object({
  id: z.string(),
  username: z.string().nullable(),
  avatarHash: z.string(),
}) satisfies z.ZodType<BoardAuthor>;

const topicRowShape = {
  id: z.string(),
  title: z.string(),
  // A newer version may have others, and answers an open page once it is deployed.
  category: z.string().transform(toBoardCategory),
  // The version before it sends none with a list, and may answer an open page after a rollback.
  tags: z.array(z.string()).default([]),
  accent: z.enum(BOARD_ACCENTS),
  creator: boardAuthorSchema.nullable(),
  replyCount: z.number(),
  createdAt: z.string(),
};

export const boardTopicRowSchema = z.object(topicRowShape) satisfies z.ZodType<BoardTopicRow>;

/** `GET /api/board/topics`: one page of the topic list. */
export const boardTopicPageSchema = z.object({
  rows: z.array(boardTopicRowSchema),
  nextSkip: z.number().nullable(),
}) satisfies z.ZodType<BoardTopicPage>;

const attachmentSchema = z.object({
  id: z.string(),
  kind: z.enum(BOARD_ATTACHMENT_KINDS),
  url: z.string(),
  posterUrl: z.string().nullable(),
  durationSeconds: z.number().nullable(),
}) satisfies z.ZodType<BoardAttachmentView>;

const pictureSchema = z.object({
  id: z.string(),
  alt: z.string(),
  url: z.string(),
  cardUrl: z.string(),
  width: z.number().nullable(),
  height: z.number().nullable(),
  song: z
    .object({
      id: z.string(),
      title: z.string(),
      artistName: z.string().nullable(),
      url: z.string(),
    })
    .nullable(),
}) satisfies z.ZodType<BoardPictureView>;

/** `GET /api/board/pictures/[id]`: where a member's own unposted picture stands. */
export const boardPictureUploadStateSchema = z.object({
  id: z.string(),
  state: z.enum(['processing', 'ready', 'failed']),
  error: z.string().nullable(),
}) satisfies z.ZodType<BoardPictureUploadState>;

const messageShape = {
  id: z.string(),
  topicId: z.string(),
  // Sent by no version before descriptions were messages.
  isDescription: z.boolean().default(false),
  parentId: z.string().nullable(),
  author: boardAuthorSchema.nullable(),
  hidden: z.boolean(),
  bodyHtml: z.string(),
  status: z.enum(BOARD_SHOWN_STATUSES),
  hasLink: z.boolean(),
  upCount: z.number(),
  downCount: z.number(),
  myVote: z.union([z.literal(1), z.literal(-1), z.literal(0)]),
  replyCount: z.number(),
  createdAt: z.string(),
  attachment: attachmentSchema.nullable(),
  // The version before pictures sends none, and may answer an open page after a rollback.
  pictures: z.array(pictureSchema).default([]),
};

export const boardMessageViewSchema = z.object(messageShape) satisfies z.ZodType<BoardMessageView>;

/** `GET /api/board/topics/[id]`: an open topic's header. */
export const boardTopicViewSchema = z.object({
  ...topicRowShape,
  description: z.string(),
  // The version before it sends none, and may answer an open page after a rollback.
  descriptionMessage: boardMessageViewSchema.nullable().default(null),
  participants: z.array(boardAuthorSchema),
  participantCount: z.number(),
}) satisfies z.ZodType<BoardTopicView>;

/** `GET /api/board/messages/[id]/replies`: the replies under one message. */
export const boardRepliesSchema = z.array(boardMessageViewSchema);

/** `GET /api/board/messages`: one page of a topic's messages. */
export const boardMessagePageSchema = z.object({
  rows: z.array(boardMessageViewSchema),
  before: z.object({ at: z.string(), id: z.string() }).nullable(),
}) satisfies z.ZodType<BoardMessagePage>;

/** `GET /api/board/held`: messages with their topic's title. */
export const boardMessagesInTopicSchema = z.array(
  z.object({ ...messageShape, topicTitle: z.string() }) satisfies z.ZodType<BoardMessageInTopicView>
);

/** `GET /api/board/messages/search`: how many messages match, and the first of them. */
export const boardMessageSearchSchema = z.object({
  total: z.number().int().nonnegative(),
  rows: z.array(z.object({ ...messageShape, topicTitle: z.string(), bodyText: z.string() })),
}) satisfies z.ZodType<BoardMessageSearchView>;

/** `GET /api/board/announcements`. */
export const boardAnnouncementsSchema = z.array(
  z.object({
    id: z.string(),
    message: z.string(),
    sentAt: z.string(),
    unread: z.boolean(),
  }) satisfies z.ZodType<BoardAnnouncement>
);

/** `GET /api/board/attaching`: the members a moderator let attach. */
export const boardAttachingRowsSchema = z.array(
  z.object({
    userId: z.string(),
    username: z.string().nullable(),
    exempt: z.boolean(),
  }) satisfies z.ZodType<BoardAttachingRow>
);

/** `GET /api/board/viewer`: who is looking, and the counts their page shows. */
export const boardViewerStateSchema = z.object({
  viewer: z
    .object({
      id: z.string(),
      username: z.string().nullable(),
      isAdmin: z.boolean(),
      isModerator: z.boolean(),
      isRemoved: z.boolean(),
      attaches: z.enum(BOARD_ATTACHES),
    })
    .nullable(),
  unreadAnnouncements: z.number(),
  heldMessages: z.number(),
  // The version before the archive sends none, and may answer an open page after a rollback.
  // A newer one may name categories this one does not have, which are left out.
  archivedCategories: z
    .array(z.string())
    .transform((named) => BOARD_CATEGORIES.filter((category) => named.includes(category)))
    .default([]),
}) satisfies z.ZodType<BoardViewerState>;

/** `GET /api/board/attachments/draft`: the member's draft, and whether they agreed. */
export const boardDraftStateSchema = z.object({
  draft: z
    .object({
      id: z.string(),
      kind: z.enum(BOARD_ATTACHMENT_KINDS),
      fileName: z.string(),
      state: z.enum(['processing', 'ready', 'failed']),
      error: z.string().nullable(),
      progress: attachmentProgressSchema.nullable(),
    })
    .nullable(),
  agreed: z.boolean(),
}) satisfies z.ZodType<BoardDraftState>;
