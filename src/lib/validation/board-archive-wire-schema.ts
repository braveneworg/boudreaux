/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { z } from 'zod';

import { BOARD_CATEGORIES } from '@/lib/constants/board';
import type {
  ArchivedMessageRow,
  ArchivedPickRow,
  ArchivedTopicRow,
  BoardArchivePage,
} from '@/lib/types/domain/board-archive';

import { boardAuthorSchema } from './board-wire-schema';

/**
 * What the archive's routes answer with, as the client hooks validate it.
 * Imported by client hooks, so it must stay free of `server-only` modules.
 */

const stampShape = { archivedAt: z.string(), archivedBy: z.string().nullable() };

const topicSchema = z.object({
  kind: z.literal('topic'),
  id: z.string(),
  title: z.string(),
  author: boardAuthorSchema,
  ...stampShape,
}) satisfies z.ZodType<ArchivedTopicRow>;

const messageSchema = z.object({
  kind: z.literal('message'),
  id: z.string(),
  topicTitle: z.string(),
  bodyText: z.string(),
  isReply: z.boolean(),
  archivedWithin: z.enum(['topic', 'thread']).nullable(),
  author: boardAuthorSchema,
  ...stampShape,
}) satisfies z.ZodType<ArchivedMessageRow>;

/** `GET /api/board/archive`: one page of what moderators archived. */
export const boardArchivePageSchema = z.object({
  rows: z.array(z.discriminatedUnion('kind', [topicSchema, messageSchema])),
  nextSkip: z.number().nullable(),
}) satisfies z.ZodType<BoardArchivePage>;

/** `GET /api/board/archive/picks`: the archived tags and categories. */
export const boardArchivedPicksSchema = z.array(
  z.object({
    pick: z.discriminatedUnion('kind', [
      z.object({ kind: z.literal('tag'), value: z.string() }),
      z.object({ kind: z.literal('category'), value: z.enum(BOARD_CATEGORIES) }),
    ]),
    ...stampShape,
  })
) satisfies z.ZodType<ArchivedPickRow[]>;
