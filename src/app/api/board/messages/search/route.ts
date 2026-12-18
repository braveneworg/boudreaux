/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { boardInvalidQuery, boardJson, boardReadRoute } from '@/lib/board/board-route';
import { BoardMessageService } from '@/lib/services/board-message-service';
import { boardMessageSearchQuerySchema } from '@/lib/validation/board-schema';

export const dynamic = 'force-dynamic';

/**
 * GET /api/board/messages/search
 *
 * The board's message search, newest first, each message with its topic's
 * title. Public, and counted against the search limit. It reads no session:
 * every caller is answered the public messages only.
 *
 * Query params:
 *   q – the term. `@name` finds that member's messages; anything else is
 *       read against the text.
 */
export const GET = boardReadRoute(
  'Board message search',
  async (request) => {
    const parsed = boardMessageSearchQuerySchema.safeParse(
      Object.fromEntries(request.nextUrl.searchParams)
    );

    return parsed.success
      ? boardJson(await BoardMessageService.search(parsed.data.q))
      : boardInvalidQuery();
  },
  'search'
);
