/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { useInfiniteQuery } from '@tanstack/react-query';

import type { InfiniteQueryOptionsOverride } from '@/hooks/query-options';
import { BOARD_REFRESH_MS } from '@/lib/constants/board';
import { queryKeys } from '@/lib/query-keys';
import type { BoardMessageCursor, BoardMessagePage } from '@/lib/types/domain/board';
import { boardMessagePageSchema } from '@/lib/validation/board-wire-schema';
import { fetchAndParse } from '@/utils/fetch-and-parse';

/**
 * Fetches one page of a topic's messages and validates it: the newest page,
 * or the page before `before`.
 *
 * @throws If the response status is not OK or the page is malformed.
 */
const fetchBoardMessages = async (
  topicId: string,
  before: BoardMessageCursor | null,
  signal?: AbortSignal
): Promise<BoardMessagePage> => {
  const params = new URLSearchParams({ topic: topicId });
  if (before) {
    params.set('at', before.at);
    params.set('id', before.id);
  }

  return fetchAndParse(`/api/board/messages?${params.toString()}`, boardMessagePageSchema, {
    signal,
    errorMessage: 'Failed to load messages',
  });
};

/**
 * React Query infinite hook for a topic's messages. The first page is the
 * newest; each further page is the one before it, for scrolling back. Rows
 * within a page run oldest first, so a caller shows the pages in reverse.
 *
 * Every loaded page is asked for again every ten seconds while the tab is
 * visible, starting from the newest, so new messages, votes and a
 * moderator's decisions appear without a refresh. Disabled while no topic
 * is open.
 *
 * @param topicId - The open topic, or `null` when none is.
 * @param options - Caller overrides spread last into `useInfiniteQuery`;
 * `enabled` can hold a read back but cannot turn it on without a topic.
 * @returns The TanStack `useInfiniteQuery` result (`data.pages`, `fetchNextPage`, etc.).
 */
export const useInfiniteBoardMessagesQuery = (
  topicId: string | null,
  options: InfiniteQueryOptionsOverride<BoardMessagePage, BoardMessageCursor | null> = {}
) =>
  useInfiniteQuery({
    queryKey: queryKeys.board.messages(topicId ?? ''),
    queryFn: ({ pageParam, signal }) => fetchBoardMessages(topicId ?? '', pageParam, signal),
    initialPageParam: null,
    getNextPageParam: (lastPage) => lastPage.before,
    refetchInterval: BOARD_REFRESH_MS,
    ...options,
    enabled: (options.enabled ?? true) && topicId !== null,
  });
