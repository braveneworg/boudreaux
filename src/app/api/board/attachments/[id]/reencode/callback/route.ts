/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { REENCODE_CALLBACK_LIMIT, reencodeCallbackLimiter } from '@/lib/config/rate-limit-tiers';
import { signedCallbackRoute } from '@/lib/decorators/signed-callback-route';
import { boardReencodeJob } from '@/lib/services/board-reencode-job';
import { submissionReencodeCallbackSchema } from '@/lib/validation/submission-attachment-schema';

export const dynamic = 'force-dynamic';

/**
 * POST /api/board/attachments/[id]/reencode/callback
 * The out-of-band completion endpoint the re-encode Lambda POSTs its result
 * to for a board message's attachment (ADR-0034). A won claim stores what
 * was written post-response. No cache revalidation: the composer polls its
 * draft.
 */
export const POST = signedCallbackRoute({
  job: boardReencodeJob,
  channel: 'callback',
  // A result is three keys and five numbers, or one failure code.
  maxBodyBytes: 16 * 1024,
  schema: submissionReencodeCallbackSchema,
  limiter: reencodeCallbackLimiter,
  limit: REENCODE_CALLBACK_LIMIT,
});
