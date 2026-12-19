/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { useQuery } from '@tanstack/react-query';

import type { QueryOptionsOverride } from '@/hooks/query-options';
import { queryKeys } from '@/lib/query-keys';
import type { BoardAttachingRow } from '@/lib/types/domain/board';
import { boardAttachingRowsSchema } from '@/lib/validation/board-wire-schema';
import { fetchAndParse } from '@/utils/fetch-and-parse';

/**
 * React Query hook for the members a moderator let attach video and audio,
 * the most recently let first.
 *
 * It asks on no timer: the list changes only when a moderator changes it,
 * and every board action that succeeds reads the board's queries again.
 * The route answers moderators only, so a caller holds the read back for
 * everyone else with `enabled: false`.
 *
 * @param options - Caller overrides spread last into `useQuery`.
 * @returns The TanStack `useQuery` result; `data` is the members.
 */
export const useBoardAttachingQuery = (options: QueryOptionsOverride<BoardAttachingRow[]> = {}) =>
  useQuery({
    queryKey: queryKeys.board.attaching(),
    queryFn: ({ signal }) =>
      fetchAndParse('/api/board/attaching', boardAttachingRowsSchema, {
        signal,
        errorMessage: 'Failed to load who can attach',
      }),
    ...options,
  });
