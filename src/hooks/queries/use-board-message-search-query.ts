/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { useQuery } from '@tanstack/react-query';

import type { QueryOptionsOverride } from '@/hooks/query-options';
import { queryKeys } from '@/lib/query-keys';
import type { BoardMessageInTopicView } from '@/lib/types/domain/board';
import { boardMessagesInTopicSchema } from '@/lib/validation/board-wire-schema';
import { fetchAndParse } from '@/utils/fetch-and-parse';

/** How long a search's results stay fresh: asking for the same term again reuses them. */
const SEARCH_STALE_MS = 30_000;

/**
 * React Query hook for the message board's search: `@name` finds that
 * member's messages, anything else is read against the text. Results are
 * newest first, each with its topic's title.
 *
 * Asked once per term and not polled: the route counts against the search
 * limit. Disabled for a blank term.
 *
 * @param term - What the reader searched for.
 * @param options - Caller overrides spread last into `useQuery`; `enabled`
 * can hold a search back but cannot run one for a blank term.
 * @returns The TanStack `useQuery` result; `data` is the matching messages.
 */
export const useBoardMessageSearchQuery = (
  term: string,
  options: QueryOptionsOverride<BoardMessageInTopicView[]> = {}
) => {
  const q = term.trim();

  return useQuery({
    queryKey: queryKeys.board.messageSearch(q),
    queryFn: ({ signal }) =>
      fetchAndParse(
        `/api/board/messages/search?${new URLSearchParams({ q }).toString()}`,
        boardMessagesInTopicSchema,
        { signal, errorMessage: 'Failed to search messages' }
      ),
    staleTime: SEARCH_STALE_MS,
    ...options,
    enabled: (options.enabled ?? true) && q !== '',
  });
};
