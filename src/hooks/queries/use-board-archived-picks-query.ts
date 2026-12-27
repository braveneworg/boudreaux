/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { useQuery } from '@tanstack/react-query';

import type { QueryOptionsOverride } from '@/hooks/query-options';
import { queryKeys } from '@/lib/query-keys';
import type { ArchivedPickRow } from '@/lib/types/domain/board-archive';
import { boardArchivedPicksSchema } from '@/lib/validation/board-archive-wire-schema';
import { fetchAndParse } from '@/utils/fetch-and-parse';

/**
 * React Query hook for the tags and categories moderators archived, the last
 * archived first. The route answers moderators only.
 *
 * @param options - Caller overrides spread last into `useQuery`.
 * @returns The TanStack `useQuery` result; `data` is the archived tags and categories.
 */
export const useBoardArchivedPicksQuery = (options: QueryOptionsOverride<ArchivedPickRow[]> = {}) =>
  useQuery({
    queryKey: queryKeys.board.archivedPicks(),
    queryFn: ({ signal }) =>
      fetchAndParse('/api/board/archive/picks', boardArchivedPicksSchema, {
        signal,
        errorMessage: 'Failed to load archived tags and categories',
      }),
    ...options,
  });
