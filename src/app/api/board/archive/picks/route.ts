/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { boardJson, boardMemberRoute } from '@/lib/board/board-route';
import { BoardArchiveReads } from '@/lib/services/board-archive-reads';
import { BoardViewerService } from '@/lib/services/board-viewer-service';

export const dynamic = 'force-dynamic';

/**
 * GET /api/board/archive/picks
 *
 * The tags and categories moderators archived, the last archived first.
 * Signed-in only, through `withAuth`; a member who is not a moderator is
 * refused by the service and answered forbidden.
 */
export const GET = boardMemberRoute('Board archived tags and categories', async (user) =>
  boardJson(await BoardArchiveReads.picks(await BoardViewerService.resolve(user)))
);
