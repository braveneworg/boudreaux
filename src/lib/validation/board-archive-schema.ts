/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { z } from 'zod';

import { normalizeBoardTag } from '@/lib/constants/board';
import { BOARD_CATEGORIES } from '@/lib/constants/board-categories';
import type { BoardArchiveSearch, BoardArchiveSubject } from '@/lib/types/domain/board-archive';

import { boardPageShape, RAW_TAG_MAX } from './board-schema';
import { objectId } from './primitives';

/** The query string of `GET /api/board/archive`. An empty `search` means everything. */
export const boardArchiveQuerySchema = z.object(
  boardPageShape
) satisfies z.ZodType<BoardArchiveSearch>;

/**
 * What the archive's Server Actions read from outside: the one thing they
 * archive, restore or delete for good. A tag is read as it is stored,
 * however it was written.
 */
export const boardArchiveSubjectSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('topic'), id: objectId }),
  z.object({ kind: z.literal('message'), id: objectId }),
  z.object({
    kind: z.literal('tag'),
    value: z.string().max(RAW_TAG_MAX).transform(normalizeBoardTag).pipe(z.string().min(1)),
  }),
  z.object({ kind: z.literal('category'), value: z.enum(BOARD_CATEGORIES) }),
]) satisfies z.ZodType<BoardArchiveSubject>;
