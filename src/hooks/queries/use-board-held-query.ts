/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { useQuery } from '@tanstack/react-query';

import type { QueryOptionsOverride } from '@/hooks/query-options';
import { BOARD_REFRESH_MS } from '@/lib/constants/board';
import { queryKeys } from '@/lib/query-keys';
import type { BoardMessageInTopicView } from '@/lib/types/domain/board';
import { boardMessagesInTopicSchema } from '@/lib/validation/board-wire-schema';
import { fetchAndParse } from '@/utils/fetch-and-parse';

/**
 * React Query hook for a moderator's queue: the messages awaiting approval,
 * oldest first, each with its topic's title.
 *
 * Asks again every ten seconds while the tab is visible. The route answers
 * moderators only, so a caller holds the read back for everyone else with
 * `enabled: false`.
 *
 * @param options - Caller overrides spread last into `useQuery`.
 * @returns The TanStack `useQuery` result; `data` is the held messages.
 */
export const useBoardHeldQuery = (options: QueryOptionsOverride<BoardMessageInTopicView[]> = {}) =>
  useQuery({
    queryKey: queryKeys.board.held(),
    queryFn: ({ signal }) =>
      fetchAndParse('/api/board/held', boardMessagesInTopicSchema, {
        signal,
        errorMessage: 'Failed to load held messages',
      }),
    refetchInterval: BOARD_REFRESH_MS,
    ...options,
  });
