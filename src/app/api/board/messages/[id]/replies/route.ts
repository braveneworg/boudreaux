/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { boardCaller, boardJson, boardNotFound, boardReadRoute } from '@/lib/board/board-route';
import { BoardMessageService } from '@/lib/services/board-message-service';
import { BoardViewerService } from '@/lib/services/board-viewer-service';
import { objectId } from '@/lib/validation/primitives';

export const dynamic = 'force-dynamic';

/**
 * GET /api/board/messages/[id]/replies
 *
 * The replies under one message, oldest first: what a thread reads when it
 * opens. Public and rate limited. As with a topic's page, a caller reads
 * the replies they may see; a message that has none they may see answers an
 * empty list.
 */
export const GET = boardReadRoute<{ id: string }>('Board replies', async (_request, { params }) => {
  const { id } = await params;
  const caller = await boardCaller();
  if (caller.banned || !objectId.safeParse(id).success) {
    return boardNotFound();
  }

  const viewer = caller.user && (await BoardViewerService.resolve(caller.user));

  return boardJson(await BoardMessageService.replies(id, viewer));
});
