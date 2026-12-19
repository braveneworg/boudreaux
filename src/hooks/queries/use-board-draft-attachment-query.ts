/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { useQuery } from '@tanstack/react-query';

import type { QueryOptionsOverride } from '@/hooks/query-options';
import { BOARD_DRAFT_POLL_MS } from '@/lib/constants/board-attachments';
import { queryKeys } from '@/lib/query-keys';
import type { BoardDraftState } from '@/lib/types/domain/board-attachment';
import { boardDraftStateSchema } from '@/lib/validation/board-wire-schema';
import { fetchAndParse } from '@/utils/fetch-and-parse';

/**
 * React Query hook for the member's draft: the one video or audio file they
 * uploaded and have not posted, and whether they accepted the upload
 * agreement.
 *
 * It asks again on a timer only while the draft is processing, which is the
 * one time it changes with nobody acting: the re-encode reports on its own.
 * The route answers signed-in members only, so a caller holds the read back
 * for anyone who may not attach with `enabled: false`.
 *
 * @param options - Caller overrides spread last into `useQuery`.
 * @returns The TanStack `useQuery` result; `data` is the draft's state.
 */
export const useBoardDraftAttachmentQuery = (options: QueryOptionsOverride<BoardDraftState> = {}) =>
  useQuery({
    queryKey: queryKeys.board.draftAttachment(),
    queryFn: ({ signal }) =>
      fetchAndParse('/api/board/attachments/draft', boardDraftStateSchema, {
        signal,
        errorMessage: 'Failed to load your attachment',
      }),
    refetchInterval: ({ state: { data } }) =>
      data?.draft?.state === 'processing' ? BOARD_DRAFT_POLL_MS : false,
    ...options,
  });
