/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { z } from 'zod';

import { BOARD_ATTACHMENT_PARTS } from '@/lib/board/board-paths';
import {
  boardCaller,
  boardInvalidQuery,
  boardNotFound,
  boardReadRoute,
  boardRedirect,
} from '@/lib/board/board-route';
import { boardAttachmentFileUrl } from '@/lib/services/board-attachment-file';
import { BoardViewerService } from '@/lib/services/board-viewer-service';
import { objectId } from '@/lib/validation/primitives';

export const dynamic = 'force-dynamic';

const querySchema = z.object({ part: z.enum(BOARD_ATTACHMENT_PARTS) });

/**
 * GET /api/board/attachments/[id]/file?part=copy|poster
 *
 * The address a message that is not public plays its attachment from
 * (ADR-0034). It sends whoever may see the message on to the file: a
 * short-lived link to the private copy, or the CDN once the message is
 * public. Everyone else, and every id that names nothing, is answered not
 * found. Rate limited, and never cached: who may see a message changes.
 */
export const GET = boardReadRoute<{ id: string }>(
  'Board attachment file',
  async (request, { params }) => {
    const { id } = await params;
    const query = querySchema.safeParse(Object.fromEntries(request.nextUrl.searchParams));
    if (!query.success) {
      return boardInvalidQuery();
    }

    const caller = await boardCaller();
    if (caller.banned || !objectId.safeParse(id).success) {
      return boardNotFound();
    }

    const viewer = caller.user && (await BoardViewerService.resolve(caller.user));
    const url = await boardAttachmentFileUrl(viewer, id, query.data.part);

    return url === null ? boardNotFound() : boardRedirect(url);
  }
);
