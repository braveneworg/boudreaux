/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import {
  keepPreviousData,
  useInfiniteQuery,
  type InfiniteData,
  type UseInfiniteQueryResult,
} from '@tanstack/react-query';

import type { InfiniteQueryOptionsOverride } from '@/hooks/query-options';
import { queryKeys } from '@/lib/query-keys';
import {
  ADMIN_USERS_PAGE_SIZE,
  adminUsersResponseSchema,
  type AdminUsersResponse,
} from '@/lib/validation/admin-user-schema';
import { fetchAndParse } from '@/utils/fetch-and-parse';

/**
 * Fetch one page of users from `/api/admin/users`.
 *
 * @param search - Part of a username or an email; empty asks for everyone.
 * @param skip - Where the page starts.
 * @param signal - TanStack Query's `AbortSignal`, so the request is dropped
 * when the list unmounts or a newer search replaces it.
 * @returns The page and where the next one starts.
 * @throws When the route refuses, or answers another shape.
 */
const fetchAdminUsers = (
  search: string,
  skip: number,
  signal?: AbortSignal
): Promise<AdminUsersResponse> => {
  const params = new URLSearchParams({ skip: String(skip), take: String(ADMIN_USERS_PAGE_SIZE) });
  if (search) {
    params.set('search', search);
  }

  return fetchAndParse(`/api/admin/users?${params.toString()}`, adminUsersResponseSchema, {
    signal,
    cache: 'no-store',
    errorMessage: 'The users could not be loaded.',
  });
};

/**
 * The admin area's list of users, a page at a time, the last to join first.
 *
 * The search is applied by the server and is part of the query key, so a new
 * search starts again from the first page; the rows of the last search stay
 * on screen until the new ones arrive. The request is never cached by the
 * browser: the list holds who is an admin.
 *
 * @param search - Part of a username or an email; empty asks for everyone.
 * @param options - Caller overrides spread last into `useInfiniteQuery`
 * (`enabled`, `staleTime`, ...); the key, the fetch and the paging are not
 * among what the type lets through.
 * @returns The TanStack `useInfiniteQuery` result.
 */
export const useInfiniteAdminUsersQuery = (
  search = '',
  options: InfiniteQueryOptionsOverride<AdminUsersResponse> = {}
): UseInfiniteQueryResult<InfiniteData<AdminUsersResponse>> =>
  useInfiniteQuery({
    queryKey: queryKeys.adminUsers.list(search),
    queryFn: ({ pageParam, signal }) => fetchAdminUsers(search, pageParam, signal),
    initialPageParam: 0,
    getNextPageParam: (lastPage) => lastPage.nextSkip,
    placeholderData: keepPreviousData,
    ...options,
  });
