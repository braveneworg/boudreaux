/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import {
  boardCaller,
  boardJson,
  boardNotFound,
  boardReadRoute,
  boardUnauthorized,
} from '@/lib/board/board-route';
import { BoardModerationService } from '@/lib/services/board-moderation-service';
import { BoardViewerService } from '@/lib/services/board-viewer-service';

export const dynamic = 'force-dynamic';

/**
 * GET /api/board/held
 *
 * The messages awaiting approval, oldest first, each with its topic's
 * title: a moderator's queue. A guest is answered unauthorized; a member
 * who is not a moderator is refused by the service and answered forbidden.
 */
export const GET = boardReadRoute('Board held messages', async () => {
  const caller = await boardCaller();
  if (caller.banned) {
    return boardNotFound();
  }

  if (caller.user === null) {
    return boardUnauthorized();
  }

  const viewer = await BoardViewerService.resolve(caller.user);

  return boardJson(await BoardModerationService.held(viewer));
});
