/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
'use client';

import { BoardConfirm } from '@/components/board/board-confirm';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import type { AdminUserDto } from '@/lib/validation/admin-user-schema';

/** The day a user joined, as the reader's own calendar has it. */
const JOINED_ON = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium' });

/** A user as a button, a question and a toast name them: by username, or by email without one. */
export const nameOf = ({ username, email }: AdminUserDto): string => username ?? email;

interface AdminUserRowProps {
  user: AdminUserDto;
  /** Makes the user an admin; the question stays open until this settles. */
  onMakeAdmin: (user: AdminUserDto) => Promise<void>;
}

/**
 * One user of the admin area's list: who they are, when they joined, and
 * either what they already are (an admin, banned) or the way to make them
 * an admin. That way asks first: nothing here takes the role back.
 */
export const AdminUserRow = ({ user, onMakeAdmin }: AdminUserRowProps) => {
  const who = nameOf(user);

  return (
    <li className="flex flex-wrap items-center justify-between gap-3 py-3">
      <div className="min-w-0">
        <p className="truncate font-medium">{user.username ?? 'No username'}</p>
        <p className="text-muted-foreground truncate text-sm">{user.email}</p>
        <p className="text-sm">
          Joined <time dateTime={user.joinedAt}>{JOINED_ON.format(new Date(user.joinedAt))}</time>
        </p>
      </div>
      <div className="flex items-center gap-2">
        {user.isAdmin && <Badge>Admin</Badge>}
        {user.isBanned && <Badge variant="destructive">Banned</Badge>}
        {!user.isAdmin && !user.isBanned && (
          <BoardConfirm
            title={`Make ${who} an admin?`}
            description="An admin can change everything in the admin area, the message board included, and can make other users admins. The role cannot be taken back from this page."
            confirmLabel="Make admin"
            trigger={
              <Button type="button" variant="outline" size="sm" aria-label={`Make ${who} an admin`}>
                Make admin
              </Button>
            }
            onConfirm={() => onMakeAdmin(user)}
          />
        )}
      </div>
    </li>
  );
};
