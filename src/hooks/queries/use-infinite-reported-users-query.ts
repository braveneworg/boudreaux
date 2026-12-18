/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { keepPreviousData, useInfiniteQuery } from '@tanstack/react-query';
import { z } from 'zod';

import type { ReportedUsersResponse } from '@/app/api/admin/reported-users/route';
import type { InfiniteQueryOptionsOverride } from '@/hooks/query-options';
import { queryKeys } from '@/lib/query-keys';
import { paginatedResponseSchema } from '@/lib/validation/pagination-schema';
import { fetchAndParse } from '@/utils/fetch-and-parse';

/** How many reported users one request asks for. */
export const REPORTED_USERS_PAGE_SIZE = 24;

const reportedUsersResponseSchema = paginatedResponseSchema(
  z.object({
    userId: z.string(),
    username: z.string().nullable(),
    email: z.string(),
    reportCount: z.number(),
    latestReportedAt: z.string(),
    removedFromBoard: z.boolean(),
  })
);

/**
 * Fetch one page of reported users from `/api/admin/reported-users`.
 *
 * @param search - Part of a username or an email; empty asks for everyone.
 * @param skip - Where the page starts.
 * @param signal - TanStack Query's `AbortSignal`, so the request is dropped
 * when the list unmounts or a newer search replaces it.
 * @returns The page and where the next one starts.
 * @throws When the route refuses, or answers another shape.
 */
const fetchReportedUsers = (
  search: string,
  skip: number,
  signal?: AbortSignal
): Promise<ReportedUsersResponse> => {
  const params = new URLSearchParams({
    skip: String(skip),
    take: String(REPORTED_USERS_PAGE_SIZE),
  });
  if (search) {
    params.set('search', search);
  }

  return fetchAndParse(
    `/api/admin/reported-users?${params.toString()}`,
    reportedUsersResponseSchema,
    {
      signal,
      cache: 'no-store',
      errorMessage: 'The reported members could not be loaded.',
    }
  );
};

/**
 * The admins' list of users reported for abuse, a page at a time.
 *
 * The search is applied by the server and is part of the query key, so a new
 * search starts again from the first page; the rows of the last search stay
 * on screen until the new ones arrive. The request is never cached by the
 * browser: the list changes whenever someone files a report.
 *
 * @param search - Part of a username or an email; empty asks for everyone.
 * @param options - Caller overrides spread last into `useInfiniteQuery`
 * (`enabled`, `staleTime`, ...); the key, the fetch and the paging are not
 * among what the type lets through.
 * @returns The TanStack `useInfiniteQuery` result.
 */
export const useInfiniteReportedUsersQuery = (
  search = '',
  options: InfiniteQueryOptionsOverride<ReportedUsersResponse> = {}
) =>
  useInfiniteQuery({
    queryKey: queryKeys.abuseReports.reportedUsers(search),
    queryFn: ({ pageParam, signal }) => fetchReportedUsers(search, pageParam, signal),
    initialPageParam: 0,
    getNextPageParam: (lastPage) => lastPage.nextSkip,
    placeholderData: keepPreviousData,
    ...options,
  });
