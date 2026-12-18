/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import {
  boardCaller,
  boardInvalidQuery,
  boardJson,
  boardNotFound,
  boardReadRoute,
} from '@/lib/board/board-route';
import { BOARD_MESSAGE_PAGE_SIZE } from '@/lib/constants/board';
import { BoardMessageService } from '@/lib/services/board-message-service';
import { BoardViewerService } from '@/lib/services/board-viewer-service';
import { boardMessagePageQuerySchema } from '@/lib/validation/board-schema';

export const dynamic = 'force-dynamic';

/**
 * GET /api/board/messages
 *
 * One page of a topic's messages, oldest first, with where the page before
 * it starts. Public and rate limited. What a caller reads is the service's
 * decision, made for them: a guest reads the approved messages, a member
 * also their own held and removed ones, a moderator also every held one.
 *
 * Query params:
 *   topic  – the topic's id.
 *   at, id – the cursor a page left: the moment and id of its oldest
 *            message. Both or neither.
 */
export const GET = boardReadRoute('Board messages', async (request) => {
  const parsed = boardMessagePageQuerySchema.safeParse(
    Object.fromEntries(request.nextUrl.searchParams)
  );
  if (!parsed.success) {
    return boardInvalidQuery();
  }

  const caller = await boardCaller();
  if (caller.banned) {
    return boardNotFound();
  }

  const { topic, at, id } = parsed.data;
  const viewer = caller.user && (await BoardViewerService.resolve(caller.user));
  const before = at !== undefined && id !== undefined ? { at, id } : undefined;

  return boardJson(await BoardMessageService.page(topic, viewer, BOARD_MESSAGE_PAGE_SIZE, before));
});
