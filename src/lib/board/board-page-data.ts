/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * What the message board's page reads on the server (ADR-0032), so the
 * board arrives with its first screen instead of four loading states: who
 * is looking, the first page of the trending topics or of those with the tag
 * or category the address names, and the topic on screen with its newest messages.
 *
 * Each is stored under the key its hook reads, in the shape its route
 * answers. The services are read directly: a request to this app's own
 * routes fails silently under load.
 */
import 'server-only';

import { boardShownTopicId } from '@/lib/board/board-paths';
import type { BoardLocation } from '@/lib/board/board-paths';
import type { BoardSessionUser } from '@/lib/board/board-standing';
import { BOARD_MESSAGE_PAGE_SIZE, BOARD_TOPIC_PAGE_SIZE } from '@/lib/constants/board';
import { queryKeys } from '@/lib/query-keys';
import { BoardMessageService } from '@/lib/services/board-message-service';
import { BoardTopicService } from '@/lib/services/board-topic-service';
import { BoardViewerService } from '@/lib/services/board-viewer-service';

import type { QueryClient } from '@tanstack/react-query';

/** The list the board opens on. */
const FIRST_SORT = 'trending';

/** The topic on screen and its newest messages, each as this reader may see it. */
const seedTopic = async (
  queryClient: QueryClient,
  user: BoardSessionUser | null,
  topicId: string
): Promise<void> => {
  const viewer = user && (await BoardViewerService.resolve(user));
  const topic = await BoardTopicService.open(topicId, viewer);
  // A topic that is gone is stored as gone, which is how its route answers.
  queryClient.setQueryData(queryKeys.board.topic(topicId), topic);
  if (topic === null) {
    return;
  }

  const messages = await BoardMessageService.page(topicId, viewer, BOARD_MESSAGE_PAGE_SIZE);
  queryClient.setQueryData(queryKeys.board.messages(topicId), {
    pages: [messages],
    pageParams: [null],
  });
};

/**
 * Read the board's first screen into a query client, for the page to
 * dehydrate.
 *
 * @param queryClient - The request's query client.
 * @param user - The signed-in user, or `null` for a guest. Never a
 * suspended account: the page refuses those before it reads anything.
 * @param location - Where the address says the reader is. Under a view no
 * topic is on screen, so none is read.
 * @returns The topic to show when the address names none: the first of that
 * list, or `null` when it is empty.
 */
export const seedBoardPage = async (
  queryClient: QueryClient,
  user: BoardSessionUser | null,
  { topicId, view, pick }: BoardLocation
): Promise<string | null> => {
  const [viewerState, topics] = await Promise.all([
    BoardViewerService.state(user),
    BoardTopicService.list({
      sort: FIRST_SORT,
      skip: 0,
      take: BOARD_TOPIC_PAGE_SIZE,
      ...(pick && { pick }),
    }),
  ]);
  queryClient.setQueryData(queryKeys.board.viewer(), viewerState);
  queryClient.setQueryData(queryKeys.board.topics(FIRST_SORT, '', pick), {
    pages: [topics],
    pageParams: [0],
  });

  const defaultTopicId = topics.rows.at(0)?.id ?? null;
  const shownTopicId = boardShownTopicId({ topicId, view }, defaultTopicId);
  if (shownTopicId !== null) {
    await seedTopic(queryClient, user, shownTopicId);
  }

  return defaultTopicId;
};
