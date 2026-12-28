/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
'use client';

import { useRef, useState } from 'react';

import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';

import { notifyIfStaleServerAction } from '@/components/stale-page-toast';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useInfiniteAdminUsersQuery } from '@/hooks/queries/use-infinite-admin-users-query';
import { useDebounce } from '@/hooks/use-debounce';
import { useHydrated } from '@/hooks/use-hydrated';
import { useInfiniteScroll } from '@/hooks/use-infinite-scroll';
import { makeUserAdminAction } from '@/lib/actions/make-user-admin-action';
import { queryKeys } from '@/lib/query-keys';
import { ADMIN_USERS_SEARCH_MAX, type AdminUserDto } from '@/lib/validation/admin-user-schema';

import { AdminUserRow, nameOf } from './admin-user-row';

const NOT_SENT = 'We could not reach the server. Check your connection and try again.';

/**
 * The site's users, for the admins who manage them: each can be searched for
 * by username or email, and made an admin. The last to join come first.
 */
export const AdminUsersList = () => {
  const [search, setSearch] = useState('');
  const sentinelRef = useRef<HTMLDivElement>(null);
  const queryClient = useQueryClient();
  const hydrated = useHydrated();
  const sought = useDebounce(search);
  const { data, isPending, isError, hasNextPage, isFetchingNextPage, fetchNextPage, refetch } =
    useInfiniteAdminUsersQuery(sought);

  useInfiniteScroll(sentinelRef, { hasNextPage, isFetchingNextPage, fetchNextPage });

  /**
   * Make a user an admin and say how it went. It never rejects: the question
   * that runs it closes when it settles. Whatever the action answers, the
   * list is read again, since a refusal means the row on screen was out of
   * date.
   */
  const makeAdmin = async (user: AdminUserDto): Promise<void> => {
    try {
      const result = await makeUserAdminAction({ userId: user.userId });
      if (result.success) {
        toast.success(`${nameOf(user)} is now an admin.`);
      } else {
        toast.error(result.error);
      }
      await queryClient.invalidateQueries({ queryKey: queryKeys.adminUsers.all });
    } catch (error) {
      // A page older than the running build gets the reload toast instead.
      if (!notifyIfStaleServerAction(error)) {
        toast.error(NOT_SENT);
      }
    }
  };

  // A signup between two reads moves every row down one, so the next page
  // starts with the user the last one ended on: each is listed once.
  const users = data && [
    ...new Map(data.pages.flatMap(({ rows }) => rows).map((user) => [user.userId, user])).values(),
  ];

  return (
    // "false" in the server markup, "true" once the handlers are attached:
    // an E2E click must wait for it or the click is lost.
    <div data-hydrated={hydrated} className="max-w-2xl space-y-4">
      <Input
        type="search"
        value={search}
        onChange={(event) => setSearch(event.target.value)}
        placeholder="Search by username or email"
        aria-label="Search users"
        maxLength={ADMIN_USERS_SEARCH_MAX}
        autoComplete="off"
        className="max-w-md"
      />

      {isPending && <p role="status">Loading the users…</p>}

      {isError && (
        <p role="alert" className="flex flex-wrap items-center gap-3">
          The users could not be loaded.
          <Button type="button" variant="outline" size="sm" onClick={() => void refetch()}>
            Try again
          </Button>
        </p>
      )}

      {users?.length === 0 && (
        <p className="text-sm">{sought ? 'No user matches that search.' : 'There are no users.'}</p>
      )}

      {users !== undefined && users.length > 0 && (
        <ul aria-label="Users" className="divide-y border-y">
          {users.map((user) => (
            <AdminUserRow key={user.userId} user={user} onMakeAdmin={makeAdmin} />
          ))}
        </ul>
      )}

      <div ref={sentinelRef} className="min-h-8">
        {isFetchingNextPage && <p role="status">Loading more users…</p>}
      </div>
    </div>
  );
};
