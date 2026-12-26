/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { boardCallerRoute, boardJson, boardNotFound } from '@/lib/board/board-route';
import { BoardTopicService } from '@/lib/services/board-topic-service';
import { BoardViewerService } from '@/lib/services/board-viewer-service';
import { objectId } from '@/lib/validation/primitives';

export const dynamic = 'force-dynamic';

/**
 * GET /api/board/topics/[id]
 *
 * An open topic's header: its title, creator, description, category, tags
 * and the members who have posted in it. Public and rate limited. A
 * description awaiting approval is answered to its author and the
 * moderators alone. An id that names nothing and a topic that is no longer
 * listed are answered alike.
 */
export const GET = boardCallerRoute<{ id: string }>('Board topic', async (_request, { params }) => {
  const { id } = await params;
  if (!objectId.safeParse(id).success) {
    return boardNotFound();
  }

  return async (user) => {
    const viewer = user && (await BoardViewerService.resolve(user));
    const topic = await BoardTopicService.open(id, viewer);

    return topic ? boardJson(topic) : boardNotFound();
  };
});
