/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { useQuery } from '@tanstack/react-query';

import type { QueryOptionsOverride } from '@/hooks/query-options';
import { queryKeys } from '@/lib/query-keys';
import type { BoardMessageSearchView } from '@/lib/types/domain/board';
import { boardMessageSearchSchema } from '@/lib/validation/board-wire-schema';
import { fetchAndParse } from '@/utils/fetch-and-parse';

/** How long a search's results stay fresh: asking for the same term again reuses them. */
const SEARCH_STALE_MS = 30_000;

/**
 * React Query hook for the message board's search. Words find a message
 * that says them, one whose author's username holds them, and one in a
 * topic they are about; `@name` finds only that member's messages. Each
 * result has its topic's title and its words as plain text.
 *
 * Asked once per term and not polled: the route counts against the search
 * limit. Disabled for a blank term.
 *
 * @param term - What the reader searched for.
 * @param options - Caller overrides spread last into `useQuery`; `enabled`
 * can hold a search back but cannot run one for a blank term.
 * @returns The TanStack `useQuery` result; `data` is how many
 * messages match, and the first of them.
 */
export const useBoardMessageSearchQuery = (
  term: string,
  options: QueryOptionsOverride<BoardMessageSearchView> = {}
) => {
  const q = term.trim();

  return useQuery({
    queryKey: queryKeys.board.messageSearch(q),
    queryFn: ({ signal }) =>
      fetchAndParse(
        `/api/board/messages/search?${new URLSearchParams({ q }).toString()}`,
        boardMessageSearchSchema,
        { signal, errorMessage: 'Failed to search messages' }
      ),
    staleTime: SEARCH_STALE_MS,
    ...options,
    enabled: (options.enabled ?? true) && q !== '',
  });
};
