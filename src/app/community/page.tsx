/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * `/community`, the message board's address (ADR-0031). The community page
 * that was here moved to `/community/submissions`; the proxy sends its old
 * deep links and user filters on (`legacy-submission-url.ts`).
 *
 * Until the board is mounted here, a visit goes on to the submissions too,
 * as a temporary redirect that the board replaces.
 */
import { redirect } from 'next/navigation';

import { SUBMISSIONS_PATH } from '@/lib/community/community-paths';

export default function CommunityPage() {
  redirect(SUBMISSIONS_PATH);
}
