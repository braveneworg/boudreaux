/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { useQuery } from '@tanstack/react-query';

import type { QueryOptionsOverride } from '@/hooks/query-options';
import { BOARD_AMBIENT_REFRESH_MS } from '@/lib/constants/board';
import { queryKeys } from '@/lib/query-keys';
import type { BoardTopicView } from '@/lib/types/domain/board';
import { boardTopicViewSchema } from '@/lib/validation/board-wire-schema';
import { fetchAndParse } from '@/utils/fetch-and-parse';

/**
 * React Query hook for an open topic's header: its title, creator,
 * description, category, tags and the members who have posted in it.
 *
 * `data` is `null` for a topic that is no longer listed, which is an answer
 * and not a failure. Asks again every thirty seconds while the tab is visible,
 * so a new participant shows without a refresh. Disabled while no topic is
 * open.
 *
 * @param topicId - The open topic, or `null` when none is.
 * @param options - Caller overrides spread last into `useQuery`; `enabled`
 * can hold a read back but cannot turn it on without a topic.
 * @returns The TanStack `useQuery` result; `data` is the topic or `null`.
 */
export const useBoardTopicQuery = (
  topicId: string | null,
  options: QueryOptionsOverride<BoardTopicView | null> = {}
) =>
  useQuery({
    queryKey: queryKeys.board.topic(topicId ?? ''),
    queryFn: ({ signal }) =>
      fetchAndParse(`/api/board/topics/${topicId ?? ''}`, boardTopicViewSchema, {
        signal,
        errorMessage: 'Failed to load the topic',
        fallbackByStatus: { 404: null },
      }),
    refetchInterval: BOARD_AMBIENT_REFRESH_MS,
    ...options,
    enabled: (options.enabled ?? true) && topicId !== null,
  });
