/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
'use client';

import { useInfiniteBoardMessagesQuery } from '@/hooks/queries/use-infinite-board-messages-query';
import { boardMentionNames } from '@/lib/board/board-mention-names';
import type { BoardTopicView } from '@/lib/types/domain/board';

/**
 * The usernames the editor's mention list offers for the open topic. It
 * reads the topic's messages from what the message list has already
 * loaded and never fetches them itself, so opening a topic reads its
 * messages once.
 *
 * @param topic - The open topic; `null` while none is.
 * @returns The usernames, each once, in alphabetical order.
 */
export const useBoardMentionNames = (topic: BoardTopicView | null): string[] => {
  const { data } = useInfiniteBoardMessagesQuery(topic?.id ?? null, {
    enabled: false,
    refetchInterval: false,
  });

  return boardMentionNames(topic, data?.pages.flatMap(({ rows }) => rows) ?? []);
};
