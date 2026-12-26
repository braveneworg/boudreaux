/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
'use client';

import { useQuery } from '@tanstack/react-query';

import type { QueryOptionsOverride } from '@/hooks/query-options';
import { boardPicturePath } from '@/lib/board/board-paths';
import { BOARD_PICTURE_POLL_MS } from '@/lib/constants/board-pictures';
import { queryKeys } from '@/lib/query-keys';
import type { BoardPictureUploadState } from '@/lib/types/domain/board-picture';
import { boardPictureUploadStateSchema } from '@/lib/validation/board-wire-schema';
import { fetchAndParse } from '@/utils/fetch-and-parse';

/**
 * React Query hook for where a picture the member uploaded stands, until it
 * is posted. It asks again on a timer only while the picture is processing.
 *
 * @param pictureId - The picture; `null` reads nothing.
 * @param options - Caller overrides spread last into `useQuery`.
 * @returns The TanStack `useQuery` result; `data` is where the picture stands.
 */
export const useBoardPictureQuery = (
  pictureId: string | null,
  options: QueryOptionsOverride<BoardPictureUploadState> = {}
) =>
  useQuery({
    queryKey: queryKeys.board.picture(pictureId ?? ''),
    queryFn: ({ signal }) =>
      fetchAndParse(boardPicturePath(pictureId ?? ''), boardPictureUploadStateSchema, {
        signal,
        errorMessage: 'Failed to load your picture',
      }),
    enabled: pictureId !== null,
    refetchInterval: ({ state: { data } }) =>
      data === undefined || data.state === 'processing' ? BOARD_PICTURE_POLL_MS : false,
    ...options,
  });
