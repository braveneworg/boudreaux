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
import { BoardAnnouncementService } from '@/lib/services/board-announcement-service';
import { BoardViewerService } from '@/lib/services/board-viewer-service';

export const dynamic = 'force-dynamic';

/**
 * GET /api/board/announcements
 *
 * The announcements an admin sent, newest first, each marked unread when it
 * was sent since this member last opened them. For a signed-in member: a
 * guest is answered unauthorized.
 */
export const GET = boardReadRoute('Board announcements', async () => {
  const caller = await boardCaller();
  if (caller.banned) {
    return boardNotFound();
  }

  if (caller.user === null) {
    return boardUnauthorized();
  }

  const viewer = await BoardViewerService.resolve(caller.user);

  return boardJson(await BoardAnnouncementService.list(viewer));
});
