/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { boardCaller, boardJson, boardNotFound, boardReadRoute } from '@/lib/board/board-route';
import { BoardViewerService } from '@/lib/services/board-viewer-service';

export const dynamic = 'force-dynamic';

/**
 * GET /api/board/viewer
 *
 * Who is looking at the board and the counts their page shows: whether they
 * may post and moderate, how many announcements they have not opened, and,
 * for a moderator, how many messages await approval. Public and rate
 * limited; a guest is answered as nobody.
 */
export const GET = boardReadRoute('Board viewer', async () => {
  const caller = await boardCaller();

  return caller.banned ? boardNotFound() : boardJson(await BoardViewerService.state(caller.user));
});
