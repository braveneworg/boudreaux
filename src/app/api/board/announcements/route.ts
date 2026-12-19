/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { boardJson, boardMemberRoute } from '@/lib/board/board-route';
import { BoardAnnouncementService } from '@/lib/services/board-announcement-service';
import { BoardViewerService } from '@/lib/services/board-viewer-service';

export const dynamic = 'force-dynamic';

/**
 * GET /api/board/announcements
 *
 * The announcements an admin sent, newest first, each marked unread when it
 * was sent since this member last opened them. Signed-in only, through
 * `withAuth`.
 */
export const GET = boardMemberRoute('Board announcements', async (user) =>
  boardJson(await BoardAnnouncementService.list(await BoardViewerService.resolve(user)))
);
