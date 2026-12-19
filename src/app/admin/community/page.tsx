/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The admin area's Community section, at `/admin/community`. The board's
 * admin pages lie under it; the section opens on the moderators.
 */
import { redirect } from 'next/navigation';

import { BOARD_MODERATORS_PATH } from '@/lib/board/board-paths';

export default function CommunityPage() {
  redirect(BOARD_MODERATORS_PATH);
}
