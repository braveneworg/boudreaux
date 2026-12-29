/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { act, screen, waitFor, within } from '@testing-library/react';

import {
  BOARD_TOPIC_AT,
  boardShowTopic,
  boardShownTopic,
  boardTopicInList,
  boardTopicPane,
  boardTopicPlace,
  boardTopicScroller,
  hideBoardTopicByScrolling,
  pageScrollsBoardTopic,
  readerScrollsBoardTopic,
  renderBoardTopicPane,
  setBoardTopicPaneScene,
} from '@/test-utils/board-topic-pane-scene';

import { boardTopicFixture } from './board-fixtures';
import { fadeInQuickly } from './board-motion';

import type * as BoardMotion from './board-motion';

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
// Counted: a topic drawn over the messages fades in, however briefly it is there.
vi.mock('./board-motion', async (original) => ({
  ...(await original<typeof BoardMotion>()),
  fadeInQuickly: vi.fn(),
}));

const ANOTHER = boardTopicFixture({ id: 'e'.repeat(24), title: 'Lathe cuts' });

beforeEach(() => {
  setBoardTopicPaneScene();
});

describe('BoardTopicPane, its topic in sight as it opens', () => {
  it('shows the topic over the messages when the one in the list is out of sight', () => {
    renderBoardTopicPane(boardTopicFixture({ description: 'Thin, bendy, loud.' }));

    const shown = screen.getByRole('dialog', { name: 'Topic' });
    expect(within(shown).getByRole('heading', { level: 2, name: 'Flexi discs' })).toBeVisible();
    expect(within(shown).getByText('Thin, bendy, loud.')).toBeVisible();
  });

  it('shows it over a topic in the list whose top has scrolled away', () => {
    boardTopicPlace.at = BOARD_TOPIC_AT.cut;

    renderBoardTopicPane();

    expect(boardShownTopic()).toBeInTheDocument();
  });

  it('shows nothing over a topic that is in sight in the list from its top', () => {
    boardTopicPlace.at = BOARD_TOPIC_AT.inSight;

    renderBoardTopicPane();

    expect(boardTopicInList()).toBeVisible();
    expect(boardTopicInList().closest('[inert]')).toBeNull();
    expect(boardShownTopic()).not.toBeInTheDocument();
    expect(boardShowTopic()).not.toBeInTheDocument();
  });

  it('leaves the focus where it is, as the reader did not ask for the topic', () => {
    renderBoardTopicPane();

    expect(screen.getByRole('dialog', { name: 'Topic' })).not.toHaveFocus();
    expect(document.body).toHaveFocus();
  });

  it('offers no Show topic while the topic is shown', () => {
    renderBoardTopicPane();

    expect(boardShownTopic()).toBeInTheDocument();
    expect(boardShowTopic()).not.toBeInTheDocument();
  });

  it('puts the shown topic before the list, so it is read before the messages', () => {
    renderBoardTopicPane();

    expect(
      screen.getByRole('dialog', { name: 'Topic' }).compareDocumentPosition(boardTopicScroller()) &
        Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
    expect(boardTopicScroller()).not.toContainElement(boardShownTopic());
  });

  it('puts the topic in the list out of reach while it is shown over it, so a reader meets it once', () => {
    renderBoardTopicPane();

    expect(boardShownTopic()).toBeInTheDocument();
    expect(boardTopicInList().closest('[inert]')).not.toBeNull();
  });

  it('has one topic for a screen reader while it is shown, in a browser that does not know inert too', () => {
    renderBoardTopicPane();

    const titles = screen.getAllByRole('heading', { level: 2, name: 'Flexi discs' });

    expect(titles).toHaveLength(1);
    expect(screen.getByRole('dialog', { name: 'Topic' })).toContainElement(titles[0] ?? null);
  });

  it('takes the shown topic away when the reader scrolls the messages, and offers Show topic', async () => {
    renderBoardTopicPane();

    readerScrollsBoardTopic();

    await waitFor(() => expect(boardShownTopic()).not.toBeInTheDocument());
    expect(boardShowTopic()).toBeInTheDocument();
    expect(boardTopicInList().closest('[inert]')).toBeNull();
  });

  it('leaves the focus where it is when the reader scrolls the topic away', async () => {
    renderBoardTopicPane();

    const showTopic = await hideBoardTopicByScrolling();

    expect(showTopic).not.toHaveFocus();
  });

  it('keeps the topic shown at a scroll the page made itself', async () => {
    renderBoardTopicPane();

    pageScrollsBoardTopic(BOARD_TOPIC_AT.gone);
    // Long enough for a topic that had begun to go to be gone.
    await act(() => new Promise((resolve) => setTimeout(resolve)));

    expect(boardShownTopic()).toBeInTheDocument();
    expect(boardShowTopic()).not.toBeInTheDocument();
  });

  it('shows the topic once the page has scrolled the one in the list out of sight', () => {
    boardTopicPlace.at = BOARD_TOPIC_AT.inSight;
    renderBoardTopicPane();

    pageScrollsBoardTopic(BOARD_TOPIC_AT.gone);

    expect(boardShownTopic()).toBeInTheDocument();
  });

  it('offers Show topic for a topic the reader scrolled away, though some of the one in the list is left', async () => {
    boardTopicPlace.at = BOARD_TOPIC_AT.cut;
    renderBoardTopicPane();

    readerScrollsBoardTopic(BOARD_TOPIC_AT.cut);

    await waitFor(() => expect(boardShownTopic()).not.toBeInTheDocument());
    expect(boardShowTopic()).toBeInTheDocument();
  });

  it('offers nothing for a topic the reader scrolled while it was in sight, until it is out of sight', () => {
    boardTopicPlace.at = BOARD_TOPIC_AT.inSight;
    renderBoardTopicPane();

    readerScrollsBoardTopic(BOARD_TOPIC_AT.inSight);
    expect(boardShowTopic()).not.toBeInTheDocument();
    pageScrollsBoardTopic(BOARD_TOPIC_AT.gone);

    expect(boardShowTopic()).toBeInTheDocument();
    expect(boardShownTopic()).not.toBeInTheDocument();
  });

  it('has the topic in sight again, with nothing over it, once the reader is back at the top', async () => {
    renderBoardTopicPane();
    await hideBoardTopicByScrolling();

    readerScrollsBoardTopic(BOARD_TOPIC_AT.inSight);

    expect(boardTopicInList().closest('[inert]')).toBeNull();
    expect(boardShownTopic()).not.toBeInTheDocument();
    expect(boardShowTopic()).not.toBeInTheDocument();
  });

  it('offers Show topic again once the reader has scrolled back down from the top', async () => {
    renderBoardTopicPane();
    await hideBoardTopicByScrolling();
    readerScrollsBoardTopic(BOARD_TOPIC_AT.inSight);

    readerScrollsBoardTopic(BOARD_TOPIC_AT.gone);

    expect(boardShowTopic()).toBeInTheDocument();
    expect(boardShownTopic()).not.toBeInTheDocument();
  });

  it('keeps the list of messages it has when another topic is opened', () => {
    const { rerender } = renderBoardTopicPane();
    const list = boardTopicScroller();

    rerender(boardTopicPane(ANOTHER));

    expect(boardTopicScroller()).toBe(list);
  });

  it('shows another topic that is opened, though the reader scrolled the last one away', async () => {
    const { rerender } = renderBoardTopicPane();
    await hideBoardTopicByScrolling();

    rerender(boardTopicPane(ANOTHER));

    expect(
      within(screen.getByRole('dialog', { name: 'Topic' })).getByRole('heading', {
        level: 2,
        name: 'Lathe cuts',
      })
    ).toBeVisible();
  });

  it('draws nothing over another topic that opens in sight, not even until it is measured', () => {
    const { rerender } = renderBoardTopicPane();
    expect(vi.mocked(fadeInQuickly).mock.calls).toHaveLength(1);

    // Where one column fits the pane is not on screen then, and nothing in it can be faded.
    boardTopicPlace.at = BOARD_TOPIC_AT.inSight;
    rerender(boardTopicPane(ANOTHER));

    expect(boardShownTopic()).not.toBeInTheDocument();
    expect(vi.mocked(fadeInQuickly).mock.calls).toHaveLength(1);
  });

  it('shows a topic again when the reader comes back to it from another', async () => {
    const { rerender } = renderBoardTopicPane();
    await hideBoardTopicByScrolling();
    rerender(boardTopicPane(ANOTHER));

    rerender(boardTopicPane(boardTopicFixture()));

    expect(
      within(screen.getByRole('dialog', { name: 'Topic' })).getByRole('heading', {
        level: 2,
        name: 'Flexi discs',
      })
    ).toBeVisible();
  });
});
