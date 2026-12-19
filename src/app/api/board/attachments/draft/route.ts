/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { boardJson, boardMemberRoute } from '@/lib/board/board-route';
import { BoardAttachmentService } from '@/lib/services/board-attachment-service';
import { BoardViewerService } from '@/lib/services/board-viewer-service';

export const dynamic = 'force-dynamic';

/**
 * GET /api/board/attachments/draft
 *
 * The member's draft (the one file they uploaded and have not posted) with
 * where its re-encode stands, and whether they accepted the upload
 * agreement. What the composer reads, and reads again while the draft is
 * processing. Signed-in only, through `withAuth`.
 */
export const GET = boardMemberRoute('Board draft attachment', async (user) =>
  boardJson(await BoardAttachmentService.draft(await BoardViewerService.resolve(user)))
);
