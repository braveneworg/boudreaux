/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { submissionReencodeCallbackSchema } from '@fakefour/job-contract';

import { REENCODE_CALLBACK_LIMIT, reencodeCallbackLimiter } from '@/lib/config/rate-limit-tiers';
import { signedCallbackRoute } from '@/lib/decorators/signed-callback-route';
import { boardPictureReencodeJob } from '@/lib/services/board-picture-reencode-job';

export const dynamic = 'force-dynamic';

/**
 * POST /api/board/pictures/[id]/reencode/callback
 * The out-of-band completion endpoint the re-encode Lambda POSTs its result
 * to for a picture in a board message (ADR-0039). A won claim stores what
 * was written post-response. No cache revalidation: the picture
 * dialog polls its picture.
 */
export const POST = signedCallbackRoute({
  job: boardPictureReencodeJob,
  channel: 'callback',
  // A result is three keys and five numbers, or one failure code.
  maxBodyBytes: 16 * 1024,
  schema: submissionReencodeCallbackSchema,
  limiter: reencodeCallbackLimiter,
  limit: REENCODE_CALLBACK_LIMIT,
});
