/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { waitFor } from '@testing-library/react';
import { renderToString } from 'react-dom/server';

import { createBoardComposerWrapper } from '@/test-utils/board-composer-scene';
import {
  BOARD_TOPIC_AT,
  boardShowTopic,
  boardShownTopic,
  boardTopicBoxInList,
  boardTopicMessages,
  boardTopicPane,
  boardTopicPlace,
  pageScrollsBoardTopic,
  readerScrollsBoardTopic,
  renderBoardTopicPane,
  setBoardTopicPaneScene,
} from '@/test-utils/board-topic-pane-scene';

import { boardTopicFixture } from './board-fixtures';

// The board runs its actions with `useBoardAction`, which holds the router for the entries that read the page again.
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('@/hooks/queries/use-infinite-board-messages-query', () => ({
  useInfiniteBoardMessagesQuery: vi.fn(),
}));
// A thread that is shut has read nothing yet.
vi.mock('@/hooks/queries/use-board-replies-query', () => ({
  useBoardRepliesQuery: () => ({ data: undefined, isPending: true }),
}));
vi.mock('./use-board-now', () => ({ useBoardNow: () => null }));

/**
 * The topic heads its first message. While earlier messages are still to
 * be read the list starts part way through the topic, and a reader at its
 * top must not meet the topic there: the messages would push it away again
 * as they came. The page here lays nothing out, so every case says where
 * the topic's box is: where the list starts, which is in sight when the
 * topic is drawn. The list has its height once the pane is drawn, so the
 * page scrolls it, as it does to the newest message, before the topic is
 * found out of sight.
 */
describe('BoardTopicPane, a topic whose earlier messages are still to be read', () => {
  beforeEach(() => {
    setBoardTopicPaneScene();
    boardTopicPlace.at = BOARD_TOPIC_AT.inSight;
    boardTopicMessages.hasEarlier = true;
  });

  it('does not draw the topic in the list', () => {
    renderBoardTopicPane();

    expect(boardTopicBoxInList()).not.toBeNull();
    expect(boardTopicBoxInList()).not.toBeVisible();
  });

  it('shows the topic over the messages as it opens, the one in the list being out of sight', () => {
    renderBoardTopicPane();

    pageScrollsBoardTopic(BOARD_TOPIC_AT.inSight);

    expect(boardShownTopic()).toBeInTheDocument();
  });

  it('offers Show topic to a reader who scrolled to the top of the messages read so far', async () => {
    renderBoardTopicPane();

    readerScrollsBoardTopic(BOARD_TOPIC_AT.inSight);

    await waitFor(() => expect(boardShownTopic()).not.toBeInTheDocument());
    expect(boardShowTopic()).toBeInTheDocument();
  });

  it('draws the topic in the list once the first message is read, and offers nothing while it is in sight', async () => {
    const topic = boardTopicFixture();
    const { rerender } = renderBoardTopicPane(topic);
    readerScrollsBoardTopic(BOARD_TOPIC_AT.inSight);
    await waitFor(() => expect(boardShowTopic()).toBeInTheDocument());

    boardTopicMessages.hasEarlier = false;
    rerender(boardTopicPane(topic));
    // The topic is drawn, which changes its size: the page measures it again.
    pageScrollsBoardTopic(BOARD_TOPIC_AT.inSight);

    expect(boardTopicBoxInList()).toBeVisible();
    expect(boardShowTopic()).not.toBeInTheDocument();
    expect(boardShownTopic()).not.toBeInTheDocument();
  });

  it('draws the topic in the list in the page the server sends, where nothing has scrolled yet', () => {
    const Wrapper = createBoardComposerWrapper();
    const sent = document.createElement('div');

    sent.innerHTML = renderToString(<Wrapper>{boardTopicPane(boardTopicFixture())}</Wrapper>);

    const heads = [...sent.querySelectorAll<HTMLElement>('[data-board-topic-head]')];
    expect(heads.map(({ hidden }) => hidden)).toEqual([false]);
  });
});
