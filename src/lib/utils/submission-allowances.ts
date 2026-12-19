/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import 'server-only';

import { spendDailyAllowance, type DailyAllowanceTier } from './daily-allowance';

/**
 * How many files a day one member may upload to attach to a message, over
 * a rolling 24 hours keyed by their account. Every upload runs a re-encode,
 * so this is what bounds an account's cost there. A member holds one draft
 * attachment at a time, so it bounds the churn of uploading and removing.
 * The tier keeps the name it had when submissions shared it, so a day's
 * count in flight is not reset by this change.
 */
export const ATTACHMENT_UPLOADS_PER_OWNER = 100;

const ATTACHMENT_UPLOAD: DailyAllowanceTier = {
  name: 'submission:attachment-upload',
  limit: ATTACHMENT_UPLOADS_PER_OWNER,
};

/** Deterministic Playwright runs must not trip production-grade limits. */
const isE2E = (): boolean => process.env.E2E_MODE === 'true';

/** Whether this owner may upload one more file today, and if so, count it. */
export const allowAttachmentUpload = async (ownerId: string): Promise<boolean> =>
  isE2E() || spendDailyAllowance(ATTACHMENT_UPLOAD, ownerId);
