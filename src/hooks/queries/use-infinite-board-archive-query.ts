/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { useInfiniteQuery } from '@tanstack/react-query';

import type { InfiniteQueryOptionsOverride } from '@/hooks/query-options';
import { BOARD_TOPIC_PAGE_SIZE } from '@/lib/constants/board';
import { queryKeys } from '@/lib/query-keys';
import type { BoardArchivePage } from '@/lib/types/domain/board-archive';
import { boardArchivePageSchema } from '@/lib/validation/board-archive-wire-schema';
import { fetchAndParse } from '@/utils/fetch-and-parse';

const fetchBoardArchive = async (
  search: string,
  skip: number,
  signal?: AbortSignal
): Promise<BoardArchivePage> => {
  const params = new URLSearchParams({ skip: String(skip), take: String(BOARD_TOPIC_PAGE_SIZE) });
  const term = search.trim();
  if (term) params.set('search', term);

  return fetchAndParse(`/api/board/archive?${params.toString()}`, boardArchivePageSchema, {
    signal,
    errorMessage: 'Failed to load the archive',
  });
};

/**
 * React Query infinite hook for the topics and messages moderators archived,
 * a page at a time, the last archived first. Each search is cached apart.
 * The route answers moderators only.
 *
 * @param search - A topic's title, a message's words or a username; empty lists everything.
 * @param options - Caller overrides spread last into `useInfiniteQuery`.
 * @returns The TanStack `useInfiniteQuery` result (`data.pages`, `fetchNextPage`, etc.).
 */
export const useInfiniteBoardArchiveQuery = (
  search: string,
  options: InfiniteQueryOptionsOverride<BoardArchivePage> = {}
) =>
  useInfiniteQuery({
    queryKey: queryKeys.board.archive(search),
    queryFn: ({ pageParam, signal }) => fetchBoardArchive(search, pageParam, signal),
    initialPageParam: 0,
    getNextPageParam: (lastPage) => lastPage.nextSkip,
    ...options,
  });
