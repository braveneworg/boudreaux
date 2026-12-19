/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { useQuery } from '@tanstack/react-query';

import type { QueryOptionsOverride } from '@/hooks/query-options';
import { queryKeys } from '@/lib/query-keys';
import type { BoardAnnouncement } from '@/lib/types/domain/board';
import { boardAnnouncementsSchema } from '@/lib/validation/board-wire-schema';
import { fetchAndParse } from '@/utils/fetch-and-parse';

/**
 * React Query hook for the announcements view: what an admin sent, newest
 * first, each marked unread when it was sent since the member last opened
 * the announcements.
 *
 * The route answers signed-in members only, so a caller holds the read back
 * for a guest with `enabled: false`.
 *
 * @param options - Caller overrides spread last into `useQuery`.
 * @returns The TanStack `useQuery` result; `data` is the announcements.
 */
export const useBoardAnnouncementsQuery = (
  options: QueryOptionsOverride<BoardAnnouncement[]> = {}
) =>
  useQuery({
    queryKey: queryKeys.board.announcements(),
    queryFn: ({ signal }) =>
      fetchAndParse('/api/board/announcements', boardAnnouncementsSchema, {
        signal,
        errorMessage: 'Failed to load announcements',
      }),
    ...options,
  });
