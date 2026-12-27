/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { boardInvalidQuery, boardJson, boardMemberRoute } from '@/lib/board/board-route';
import { BoardArchiveReads } from '@/lib/services/board-archive-reads';
import { BoardViewerService } from '@/lib/services/board-viewer-service';
import { boardArchiveQuerySchema } from '@/lib/validation/board-archive-schema';

export const dynamic = 'force-dynamic';

/**
 * GET /api/board/archive
 *
 * One page of the topics and messages moderators archived, the last archived
 * first. Signed-in only, through `withAuth`; a member who is not a moderator
 * is refused by the service and answered forbidden.
 *
 * Query params:
 *   skip, take – the page; `take` is at most 40 and defaults to 20.
 *   search     – a term read against the topics' titles, the messages' words
 *                and the usernames of who wrote them.
 */
export const GET = boardMemberRoute('Board archive', async (user, request) => {
  const parsed = boardArchiveQuerySchema.safeParse(
    Object.fromEntries(request.nextUrl.searchParams)
  );
  if (!parsed.success) {
    return boardInvalidQuery();
  }

  return boardJson(
    await BoardArchiveReads.page(await BoardViewerService.resolve(user), parsed.data)
  );
});
