/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { boardJson, boardMemberRoute } from '@/lib/board/board-route';
import { BoardModerationService } from '@/lib/services/board-moderation-service';
import { BoardViewerService } from '@/lib/services/board-viewer-service';

export const dynamic = 'force-dynamic';

/**
 * GET /api/board/held
 *
 * The messages awaiting approval, oldest first, each with its topic's
 * title: a moderator's queue. Signed-in only, through `withAuth`; a member
 * who is not a moderator is refused by the service and answered forbidden.
 */
export const GET = boardMemberRoute('Board held messages', async (user) =>
  boardJson(await BoardModerationService.held(await BoardViewerService.resolve(user)))
);
