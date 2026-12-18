/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { boardInvalidQuery, boardJson, boardReadRoute } from '@/lib/board/board-route';
import { BoardTopicService } from '@/lib/services/board-topic-service';
import { boardTopicListQuerySchema } from '@/lib/validation/board-schema';

export const dynamic = 'force-dynamic';

/**
 * GET /api/board/topics
 *
 * One page of the board's topic list. Public and rate limited; it reads no
 * session, and answers every caller the same listed topics.
 *
 * Query params:
 *   sort       – `trending` (the default), `recent` or `oldest`.
 *   skip, take – the page; `take` is at most 40 and defaults to 20.
 *   search     – a term read against the title, the category, the tags and
 *                the creator's username.
 */
export const GET = boardReadRoute('Board topics', async (request) => {
  const parsed = boardTopicListQuerySchema.safeParse(
    Object.fromEntries(request.nextUrl.searchParams)
  );
  if (!parsed.success) {
    return boardInvalidQuery();
  }

  const { sort, skip, take, search } = parsed.data;

  return boardJson(
    await BoardTopicService.list({ sort, skip, take, ...(search !== '' && { search }) })
  );
});
