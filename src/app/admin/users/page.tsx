/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Where an admin finds a user and makes them an admin, at `/admin/users`.
 * The admin layout lets admins alone in; the list is read from
 * `/api/admin/users`, which asks again.
 */
import Link from 'next/link';

import { UserCog } from 'lucide-react';

import { SectionHeader } from '@/components/ui/section-header';
import { ZinePanel } from '@/components/ui/zine-panel';
import { BOARD_MODERATORS_PATH } from '@/lib/board/board-paths';

import { AdminUsersList } from './admin-users-list';

import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Users' };

const USERS_PATH = '/admin/users';

const BREADCRUMBS = [
  { anchorText: 'Admin', url: '/admin', isActive: false },
  { anchorText: 'Users', url: USERS_PATH, isActive: true },
];

export default function UsersPage() {
  return (
    <ZinePanel accent="kraft" tape={false} contentClassName="space-y-6" breadcrumbs={BREADCRUMBS}>
      <SectionHeader
        icon={UserCog}
        title="Users"
        helpText="Everyone with an account, the last to join first. An admin can change everything in the admin area, the message board included, and can make other users admins. Someone who is signed in when they are made an admin may wait up to five minutes for it to take effect. A banned user cannot be made an admin, and the role cannot be taken back from this page."
      />
      <Link href={BOARD_MODERATORS_PATH} className="inline-block underline underline-offset-4">
        Board moderators
      </Link>
      <AdminUsersList />
    </ZinePanel>
  );
}
