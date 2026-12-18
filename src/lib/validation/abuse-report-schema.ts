/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */
import { z } from 'zod';

import { username } from './primitives';

/**
 * Payload for the public "Report abuse (anonymously)" submission.
 *
 * Anonymity is enforced server-side: the action ignores any client-
 * supplied reporter identity and uses the auth session instead. We
 * accept only the target username here.
 */
export const submitAbuseReportSchema = z.object({
  // Any name the change form can create can be reported; whitespace around
  // a pasted name is forgiven.
  reportedUsername: z.string().trim().pipe(username),
});

export type SubmitAbuseReportInput = z.infer<typeof submitAbuseReportSchema>;
