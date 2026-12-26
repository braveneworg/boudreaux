/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { boardCallerRoute, boardJson, boardNotFound } from '@/lib/board/board-route';
import { BoardPictureService } from '@/lib/services/board-picture-service';
import { BoardViewerService } from '@/lib/services/board-viewer-service';
import { objectId } from '@/lib/validation/primitives';

export const dynamic = 'force-dynamic';

/**
 * GET /api/board/pictures/[id]
 *
 * Where a picture its author has not posted stands: processing, ready or
 * failed (ADR-0039). The picture dialog asks again while it is processing.
 * It answers the author alone; everyone else, and a picture that was posted,
 * is answered not found.
 */
export const GET = boardCallerRoute<{ id: string }>(
  'Board picture',
  async (_request, { params }) => {
    const { id } = await params;

    return async (user) => {
      if (user === null || !objectId.safeParse(id).success) {
        return boardNotFound();
      }

      const state = await BoardPictureService.uploadState(
        await BoardViewerService.resolve(user),
        id
      );

      return state === null ? boardNotFound() : boardJson(state);
    };
  }
);
