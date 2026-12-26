/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { z } from 'zod';

import { BOARD_PICTURE_PARTS } from '@/lib/board/board-paths';
import {
  boardCallerRoute,
  boardInvalidQuery,
  boardNotFound,
  boardRedirect,
} from '@/lib/board/board-route';
import { boardPictureFileUrl } from '@/lib/services/board-picture-file';
import { BoardViewerService } from '@/lib/services/board-viewer-service';
import { objectId } from '@/lib/validation/primitives';

export const dynamic = 'force-dynamic';

const querySchema = z.object({ part: z.enum(BOARD_PICTURE_PARTS) });

/**
 * GET /api/board/pictures/[id]/file?part=copy|card
 *
 * The address a picture that is not public is read from (ADR-0039). It
 * sends whoever may see its message on to the file: a short-lived link to
 * the private copy, or the CDN once the message is public. A picture its
 * author has not posted answers them alone. Everyone else, and every id
 * that names nothing, is answered not found. Rate limited, and never cached:
 * who may see a message changes.
 */
export const GET = boardCallerRoute<{ id: string }>(
  'Board picture file',
  async (request, { params }) => {
    const { id } = await params;
    const query = querySchema.safeParse(Object.fromEntries(request.nextUrl.searchParams));
    if (!query.success) {
      return boardInvalidQuery();
    }

    const { part } = query.data;

    return async (user) => {
      if (!objectId.safeParse(id).success) {
        return boardNotFound();
      }

      const viewer = user && (await BoardViewerService.resolve(user));
      const url = await boardPictureFileUrl(viewer, id, part);

      return url === null ? boardNotFound() : boardRedirect(url);
    };
  }
);
