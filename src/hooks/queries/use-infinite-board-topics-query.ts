/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { useInfiniteQuery } from '@tanstack/react-query';

import type { InfiniteQueryOptionsOverride } from '@/hooks/query-options';
import { boardPickParams } from '@/lib/board/board-pick';
import type { BoardTopicPick } from '@/lib/board/board-pick';
import { BOARD_AMBIENT_REFRESH_MS, BOARD_TOPIC_PAGE_SIZE } from '@/lib/constants/board';
import type { BoardTopicSort } from '@/lib/constants/board';
import { queryKeys } from '@/lib/query-keys';
import type { BoardTopicPage } from '@/lib/types/domain/board';
import { boardTopicPageSchema } from '@/lib/validation/board-wire-schema';
import { fetchAndParse } from '@/utils/fetch-and-parse';

/** Which topic list to read: its order, and what it is narrowed to. */
interface BoardTopicList {
  sort: BoardTopicSort;
  /** A category, tag, title or username; empty lists every topic. */
  search: string;
  /** A tag or a category, which brings an order of its own; `null` lists every topic. */
  pick?: BoardTopicPick | null;
}

/**
 * Fetches one page of a topic list and validates it.
 *
 * @throws If the response status is not OK or the page is malformed.
 */
const fetchBoardTopics = async (
  { sort, search, pick = null }: BoardTopicList,
  skip: number,
  signal?: AbortSignal
): Promise<BoardTopicPage> => {
  const params = new URLSearchParams({
    sort,
    skip: String(skip),
    take: String(BOARD_TOPIC_PAGE_SIZE),
    ...boardPickParams(pick),
  });
  const term = search.trim();
  if (term) params.set('search', term);

  return fetchAndParse(`/api/board/topics?${params.toString()}`, boardTopicPageSchema, {
    signal,
    errorMessage: 'Failed to load topics',
  });
};

/**
 * React Query infinite hook for the message board's topic list, a page at a
 * time for infinite scroll.
 *
 * The order, the search and the pick are part of the query key, so each list
 * is cached apart. Every loaded page is asked for again every thirty seconds
 * while the tab is visible, so a new topic and a changed reply count show
 * without a refresh.
 *
 * @param list - The order (`trending`, `recent`, `oldest`), the search and the pick.
 * @param options - Caller overrides spread last into `useInfiniteQuery`.
 * @returns The TanStack `useInfiniteQuery` result (`data.pages`, `fetchNextPage`, etc.).
 */
export const useInfiniteBoardTopicsQuery = (
  { sort, search, pick = null }: BoardTopicList,
  options: InfiniteQueryOptionsOverride<BoardTopicPage> = {}
) =>
  useInfiniteQuery({
    queryKey: queryKeys.board.topics(sort, search, pick),
    queryFn: ({ pageParam, signal }) => fetchBoardTopics({ sort, search, pick }, pageParam, signal),
    initialPageParam: 0,
    getNextPageParam: (lastPage) => lastPage.nextSkip,
    refetchInterval: BOARD_AMBIENT_REFRESH_MS,
    ...options,
  });
