/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { useQuery } from '@tanstack/react-query';

import type { QueryOptionsOverride } from '@/hooks/query-options';
import { BOARD_REFRESH_MS } from '@/lib/constants/board';
import { queryKeys } from '@/lib/query-keys';
import type { BoardMessageView } from '@/lib/types/domain/board';
import { boardRepliesSchema } from '@/lib/validation/board-wire-schema';
import { fetchAndParse } from '@/utils/fetch-and-parse';

/**
 * React Query hook for the replies under one message, oldest first: what a
 * message reads when its thread is asked for.
 *
 * Asks again every ten seconds while the thread is open and the tab is
 * visible, so a new reply shows without a refresh. Every message on screen
 * holds this read, switched off until its thread is asked for, so a thread
 * that is shut asks the server nothing.
 *
 * @param messageId - The message the thread is under, or `null`.
 * @param options - Caller overrides spread last into `useQuery`; `enabled`
 * can hold a read back but cannot turn it on without a message.
 * @returns The TanStack `useQuery` result; `data` is the replies.
 */
export const useBoardRepliesQuery = (
  messageId: string | null,
  options: QueryOptionsOverride<BoardMessageView[]> = {}
) =>
  useQuery({
    queryKey: queryKeys.board.replies(messageId ?? ''),
    queryFn: ({ signal }) =>
      fetchAndParse(`/api/board/messages/${messageId ?? ''}/replies`, boardRepliesSchema, {
        signal,
        errorMessage: 'Failed to load replies',
      }),
    refetchInterval: BOARD_REFRESH_MS,
    ...options,
    enabled: (options.enabled ?? true) && messageId !== null,
  });
