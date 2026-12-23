/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import {
  boardCaller,
  boardInvalidQuery,
  boardJson,
  boardNotFound,
  boardReadRoute,
} from '@/lib/board/board-route';
import { BoardMessageService } from '@/lib/services/board-message-service';
import { BoardViewerService } from '@/lib/services/board-viewer-service';
import { boardMessageSearchQuerySchema } from '@/lib/validation/board-schema';

export const dynamic = 'force-dynamic';

/**
 * GET /api/board/messages/search
 *
 * The board's message search: how many messages match, and the first of
 * them, each with its topic's title. Public, and counted against the search limit. Every caller is
 * answered the public messages only; a signed-in member's are marked with
 * their own votes, so a vote cast from a result is not undone by the next
 * press.
 *
 * Query params:
 *   q – the term. `@name` finds that member's messages; anything else
 *       finds a message by its words, its author's username, or its
 *       topic's title, tag or category.
 */
export const GET = boardReadRoute(
  'Board message search',
  async (request) => {
    const parsed = boardMessageSearchQuerySchema.safeParse(
      Object.fromEntries(request.nextUrl.searchParams)
    );
    if (!parsed.success) {
      return boardInvalidQuery();
    }

    const caller = await boardCaller();
    if (caller.banned) {
      return boardNotFound();
    }

    const viewer = caller.user && (await BoardViewerService.resolve(caller.user));

    return boardJson(await BoardMessageService.search(parsed.data.q, viewer));
  },
  'search'
);
