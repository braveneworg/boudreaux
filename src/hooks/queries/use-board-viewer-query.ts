/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { useQuery } from '@tanstack/react-query';

import type { QueryOptionsOverride } from '@/hooks/query-options';
import { BOARD_AMBIENT_REFRESH_MS } from '@/lib/constants/board';
import { queryKeys } from '@/lib/query-keys';
import type { BoardViewerState } from '@/lib/types/domain/board';
import { boardViewerStateSchema } from '@/lib/validation/board-wire-schema';
import { fetchAndParse } from '@/utils/fetch-and-parse';

/**
 * React Query hook for who is looking at the message board and the counts
 * their page goes by: whether they may post and moderate, their unread
 * announcements and, for a moderator, the messages awaiting approval. A
 * guest is answered with `viewer: null`.
 *
 * Asks again every thirty seconds while the tab is visible, so a count, a new
 * role or a removal shows without a refresh. Forwards the query's
 * `AbortSignal` to `fetch`.
 *
 * @param options - Caller overrides spread last into `useQuery` (e.g.
 * `refetchInterval`, `enabled`).
 * @returns The TanStack `useQuery` result; `data` is the viewer's state.
 */
export const useBoardViewerQuery = (options: QueryOptionsOverride<BoardViewerState> = {}) =>
  useQuery({
    queryKey: queryKeys.board.viewer(),
    queryFn: ({ signal }) =>
      fetchAndParse('/api/board/viewer', boardViewerStateSchema, {
        signal,
        errorMessage: 'Failed to load your board status',
      }),
    refetchInterval: BOARD_AMBIENT_REFRESH_MS,
    ...options,
  });
