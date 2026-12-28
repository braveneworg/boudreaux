/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { boardJson, boardMemberRoute } from '@/lib/board/board-route';
import { BoardAttachingService } from '@/lib/services/board-attaching-service';
import { BoardViewerService } from '@/lib/services/board-viewer-service';

export const dynamic = 'force-dynamic';

/**
 * GET /api/board/attaching
 *
 * The members a moderator let attach video and audio, the most recently let
 * first, each with whether a moderator exempted them from approval. Signed-in
 * only, through `withAuth`; a member who is not a moderator is refused by
 * the service and answered forbidden.
 */
export const GET = boardMemberRoute('Board members let attach', async (user) =>
  boardJson(await BoardAttachingService.list(await BoardViewerService.resolve(user)))
);
