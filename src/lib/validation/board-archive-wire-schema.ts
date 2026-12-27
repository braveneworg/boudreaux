/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { z } from 'zod';

import { toBoardPick } from '@/lib/board/board-pick';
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

/**
 * `GET /api/board/archive/picks`: the archived tags and categories. A newer
 * version may name a category this one does not have, which is left out.
 */
export const boardArchivedPicksSchema = z
  .array(
    z.object({
      pick: z.object({ kind: z.enum(['tag', 'category']), value: z.string() }),
      ...stampShape,
    })
  )
  .transform((rows) =>
    rows.flatMap(({ pick: sent, ...stamp }) => {
      const pick = toBoardPick(sent);

      return pick === null ? [] : [{ pick, ...stamp }];
    })
  ) satisfies z.ZodType<ArchivedPickRow[]>;
