/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';

import {
  boardMessageFixture,
  boardTopicFixture,
  boardViewerFixture,
} from '@/components/board/board-fixtures';
import { BoardTopicPane } from '@/components/board/board-topic-pane';
import { useInfiniteBoardMessagesQuery } from '@/hooks/queries/use-infinite-board-messages-query';
import type { BoardTopicView } from '@/lib/types/domain/board';
import { createBoardComposerWrapper } from '@/test-utils/board-composer-scene';

import type { RenderResult } from '@testing-library/react';

/**
 * What the specs of an open topic's pane share: the pane, the list its
 * topic and messages scroll in, and where on the page the topic in that
 * list is, which the test page does not lay out. A spec that uses it
 * stands in for `use-infinite-board-messages-query` itself.
 */

/** A box from one edge down to another. */
const box = (top: number, bottom: number): DOMRect => new DOMRect(0, top, 600, bottom - top);

/** Where the topic in the list can be. The list itself starts at 0. */
export const BOARD_TOPIC_AT = {
  /** In sight from its top. */
  inSight: box(0, 150),
  /** Its top scrolled away, the rest in sight. */
  cut: box(-60, 90),
  /** All of it scrolled away. */
  gone: box(-150, 0),
} as const;

/**
 * Where the topic in the list is now, which a spec moves before it
 * scrolls, and whether all of the list fits, so that nothing in it scrolls.
 */
export const boardTopicPlace: { at: DOMRect; listFits: boolean } = {
  at: BOARD_TOPIC_AT.gone,
  listFits: false,
};

/**
 * Whether messages before the one read are still to be read, which a spec
 * says before it draws the pane, or before it draws it again.
 */
export const boardTopicMessages: { hasEarlier: boolean } = { hasEarlier: false };

/** Only what the pane and its list read of the query's answer: one message read. */
const boardMessagesAnswer = () => {
  const { hasEarlier } = boardTopicMessages;
  const before = hasEarlier ? { at: '2026-01-01T00:00:00.000Z', id: 'f'.repeat(24) } : null;

  return {
    data: { pages: [{ rows: [boardMessageFixture()], before }] },
    isError: false,
    hasNextPage: hasEarlier,
    isFetchingNextPage: false,
    fetchNextPage: vi.fn(),
    refetch: vi.fn(),
  } as never;
};

/**
 * Give the spec file that calls it a pane with one message read, on a page
 * that answers where the topic in the list is: out of sight before each
 * test, as it is when the list opens at its newest message. No earlier
 * message is left to read. Called in `beforeEach`.
 */
export const setBoardTopicPaneScene = (): void => {
  boardTopicPlace.at = BOARD_TOPIC_AT.gone;
  boardTopicPlace.listFits = false;
  boardTopicMessages.hasEarlier = false;
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function rect(
    this: HTMLElement
  ) {
    return this.dataset.boardTopicHead === undefined ? new DOMRect() : boardTopicPlace.at;
  });
  vi.mocked(useInfiniteBoardMessagesQuery).mockImplementation(boardMessagesAnswer);
};

/** The pane with this topic open. */
export const boardTopicPane = (topic: BoardTopicView) => (
  <BoardTopicPane
    topicQuery={{ data: topic, isError: false, isFetching: false, refetch: vi.fn() }}
    viewer={boardViewerFixture()}
    mentionNames={[]}
  />
);

/** The list the topic and its messages scroll in. */
export const boardTopicScroller = (): HTMLElement => {
  const list = screen.getByRole('list', { name: 'Messages' }).closest('[data-board-scroller]');
  if (!(list instanceof HTMLElement)) {
    throw new Error('The messages are in no list that scrolls.');
  }

  return list;
};

/**
 * The pane on the page, its list 600px tall with 2,000px in it, unless the
 * spec says all of it fits. The messages read from the composer what the
 * reader posted, and their threads write in it.
 */
export const renderBoardTopicPane = (topic = boardTopicFixture()): RenderResult => {
  const rendered = render(boardTopicPane(topic), { wrapper: createBoardComposerWrapper() });
  Object.defineProperties(boardTopicScroller(), {
    clientHeight: { get: () => 600 },
    scrollHeight: { get: () => (boardTopicPlace.listFits ? 600 : 2000) },
  });

  return rendered;
};

/**
 * The title of the topic in the list, which a shown one lies over. It is
 * found under a shown one too, where it is hidden from a screen reader.
 */
export const boardTopicInList = (name = 'Flexi discs'): HTMLElement =>
  within(boardTopicScroller()).getByRole('heading', { level: 2, name, hidden: true });

/** The box the topic in the list is in, which takes the focus when a shown one goes as it comes into sight. */
export const boardTopicBoxInList = (): HTMLElement | null =>
  boardTopicInList().closest<HTMLElement>('[data-board-topic-head]');

/** The topic shown over the messages, when it is. */
export const boardShownTopic = (): HTMLElement | null =>
  screen.queryByRole('dialog', { name: 'Topic' });

/** Show topic, when it is offered. */
export const boardShowTopic = (): HTMLElement | null =>
  screen.queryByRole('button', { name: 'Show topic' });

/** The page scrolls the list itself, and the topic in it is here then: the reader did nothing. */
export const pageScrollsBoardTopic = (at: DOMRect): void => {
  boardTopicPlace.at = at;
  fireEvent.scroll(boardTopicScroller());
};

/** The reader turns the wheel over the messages, which leaves the topic in the list here. */
export const readerScrollsBoardTopic = (at: DOMRect = BOARD_TOPIC_AT.gone): void => {
  fireEvent.wheel(boardTopicScroller(), { deltaY: -40 });
  pageScrollsBoardTopic(at);
};

/** The reader scrolls the topic that showed as the pane opened away, and Show topic is offered. */
export const hideBoardTopicByScrolling = async (): Promise<HTMLElement> => {
  readerScrollsBoardTopic();
  await waitFor(() => expect(boardShownTopic()).not.toBeInTheDocument());

  return screen.getByRole('button', { name: 'Show topic' });
};
