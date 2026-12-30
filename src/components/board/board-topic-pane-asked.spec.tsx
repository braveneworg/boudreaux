/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import type { BoardTopicView } from '@/lib/types/domain/board';
import {
  BOARD_TOPIC_AT,
  boardShowTopic,
  boardShownTopic,
  boardTopicBoxInList,
  boardTopicInList,
  boardTopicPlace,
  boardTopicScroller,
  hideBoardTopicByScrolling,
  pageScrollsBoardTopic,
  readerScrollsBoardTopic,
  renderBoardTopicPane,
  setBoardTopicPaneScene,
} from '@/test-utils/board-topic-pane-scene';

import { boardMessageFixture, boardPictureFixture, boardTopicFixture } from './board-fixtures';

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

/** A topic whose description has a picture, so it is under the header and not in it. */
const picturedTopic = (): BoardTopicView =>
  boardTopicFixture({
    description: '',
    descriptionMessage: boardMessageFixture({
      isDescription: true,
      bodyHtml: '<p>One of a kind.</p>',
      pictures: [boardPictureFixture()],
    }),
  });

/** Open a topic, scroll it away, press Show topic, and answer the topic that shows. */
const askFor = async (topic?: BoardTopicView): Promise<HTMLElement> => {
  renderBoardTopicPane(topic);
  await userEvent.click(await hideBoardTopicByScrolling());

  return screen.getByRole('dialog', { name: 'Topic' });
};

beforeEach(() => {
  setBoardTopicPaneScene();
});

describe('BoardTopicPane, its topic shown and hidden when asked', () => {
  it('offers Show topic in the list, after the topic it brings back', async () => {
    renderBoardTopicPane();

    const button = await hideBoardTopicByScrolling();

    expect(boardTopicScroller()).toContainElement(button);
    expect(
      boardTopicInList().compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
  });

  it('shows the topic over the messages, outside the list that scrolls, so the list stays where it is', async () => {
    const shown = await askFor(boardTopicFixture({ description: 'Thin, bendy, loud.' }));

    expect(boardTopicScroller()).not.toContainElement(shown);
    expect(within(shown).getByRole('heading', { level: 2, name: 'Flexi discs' })).toBeVisible();
    expect(within(shown).getByText('Thin, bendy, loud.')).toBeVisible();
  });

  it('shows with it a description that is under the header', async () => {
    const shown = await askFor(picturedTopic());

    expect(within(shown).getByText('One of a kind.')).toBeVisible();
  });

  it('gives the topic the reader asked for the focus, so a keyboard is in it', async () => {
    const shown = await askFor();

    expect(shown).toHaveFocus();
  });

  it('offers Show topic no more while the topic is shown', async () => {
    await askFor();

    expect(boardShowTopic()).not.toBeInTheDocument();
  });

  it('has Hide topic at the foot of the shown topic', async () => {
    const shown = await askFor();

    expect(shown.lastElementChild).toContainElement(
      within(shown).getByRole('button', { name: 'Hide topic' })
    );
  });

  it('takes the topic away at Hide topic and gives the focus back to Show topic', async () => {
    const shown = await askFor();

    await userEvent.click(within(shown).getByRole('button', { name: 'Hide topic' }));

    await waitFor(() => expect(shown).not.toBeInTheDocument());
    expect(screen.getByRole('button', { name: 'Show topic' })).toHaveFocus();
  });

  it('takes the topic away on Escape and gives the focus back to Show topic', async () => {
    const shown = await askFor();

    await userEvent.keyboard('{Escape}');

    await waitFor(() => expect(shown).not.toBeInTheDocument());
    expect(screen.getByRole('button', { name: 'Show topic' })).toHaveFocus();
  });

  it('takes a topic that showed by itself away at Hide topic, and gives the focus to Show topic', async () => {
    renderBoardTopicPane();
    const shown = screen.getByRole('dialog', { name: 'Topic' });

    await userEvent.click(within(shown).getByRole('button', { name: 'Hide topic' }));

    await waitFor(() => expect(shown).not.toBeInTheDocument());
    expect(screen.getByRole('button', { name: 'Show topic' })).toHaveFocus();
  });

  it('gives the focus to Show topic when the topic is hidden over one in the list that is partly in sight', async () => {
    boardTopicPlace.at = BOARD_TOPIC_AT.cut;
    renderBoardTopicPane();
    const shown = screen.getByRole('dialog', { name: 'Topic' });

    await userEvent.click(within(shown).getByRole('button', { name: 'Hide topic' }));

    await waitFor(() => expect(shown).not.toBeInTheDocument());
    expect(screen.getByRole('button', { name: 'Show topic' })).toHaveFocus();
  });

  it('takes the topic the reader asked for away when they scroll the messages', async () => {
    const shown = await askFor();

    readerScrollsBoardTopic();

    await waitFor(() => expect(shown).not.toBeInTheDocument());
    // The focus was in the topic, and is not left on nothing.
    expect(screen.getByRole('button', { name: 'Show topic' })).toHaveFocus();
  });

  it('puts the topic in the list back in reach once the shown one is hidden', async () => {
    const shown = await askFor();

    await userEvent.click(within(shown).getByRole('button', { name: 'Hide topic' }));

    await waitFor(() => expect(boardTopicInList().closest('[inert]')).toBeNull());
    expect(boardShownTopic()).not.toBeInTheDocument();
  });
});

describe('BoardTopicPane, its topic in the list again', () => {
  it('offers Show topic, and draws nothing, when a topic the reader had in the list again goes out of sight', () => {
    renderBoardTopicPane();

    // Whatever brought the list to its top, heard as the reader's or not.
    pageScrollsBoardTopic(BOARD_TOPIC_AT.inSight);
    pageScrollsBoardTopic(BOARD_TOPIC_AT.gone);

    expect(boardShownTopic()).not.toBeInTheDocument();
    expect(boardShowTopic()).toBeInTheDocument();
  });

  it('gives the focus to the topic in the list when the shown one it was in goes as that comes into sight', async () => {
    renderBoardTopicPane();
    await userEvent.click(await hideBoardTopicByScrolling());
    expect(screen.getByRole('dialog', { name: 'Topic' })).toHaveFocus();

    pageScrollsBoardTopic(BOARD_TOPIC_AT.inSight);

    await waitFor(() => expect(boardTopicBoxInList()).toHaveFocus());
    // A browser gives the focus to nothing that cannot take it.
    expect(boardTopicBoxInList()).toHaveAttribute('tabindex', '-1');
    expect(boardShownTopic()).not.toBeInTheDocument();
  });

  it('leaves the focus where it is when a topic that showed by itself goes as the one in the list comes into sight', () => {
    renderBoardTopicPane();

    pageScrollsBoardTopic(BOARD_TOPIC_AT.inSight);

    expect(boardShownTopic()).not.toBeInTheDocument();
    expect(document.body).toHaveFocus();
  });

  it('keeps the topic for a reader who turns the wheel while there is nothing to scroll, as before the messages have come', () => {
    boardTopicPlace.at = BOARD_TOPIC_AT.inSight;
    boardTopicPlace.listFits = true;
    renderBoardTopicPane();

    readerScrollsBoardTopic(BOARD_TOPIC_AT.inSight);
    boardTopicPlace.listFits = false;
    pageScrollsBoardTopic(BOARD_TOPIC_AT.gone);

    expect(boardShownTopic()).toBeInTheDocument();
  });
});
