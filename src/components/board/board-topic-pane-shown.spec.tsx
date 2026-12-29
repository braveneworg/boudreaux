/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { useInfiniteBoardMessagesQuery } from '@/hooks/queries/use-infinite-board-messages-query';
import type { BoardTopicView } from '@/lib/types/domain/board';
import { createBoardComposerWrapper } from '@/test-utils/board-composer-scene';

import {
  boardMessageFixture,
  boardPictureFixture,
  boardTopicFixture,
  boardViewerFixture,
} from './board-fixtures';
import { BoardTopicPane } from './board-topic-pane';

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

/** The pane with this topic open. */
const pane = (topic: BoardTopicView) => (
  <BoardTopicPane
    topicQuery={{ data: topic, isError: false, isFetching: false, refetch: vi.fn() }}
    viewer={boardViewerFixture()}
    mentionNames={[]}
  />
);

// The messages read from the composer what the reader posted, and their threads write in it.
const renderPane = (topic = boardTopicFixture()) =>
  render(pane(topic), { wrapper: createBoardComposerWrapper() });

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

/** The list the topic and its messages scroll in. */
const scroller = (): HTMLElement | null =>
  screen.getByRole('list', { name: 'Messages' }).parentElement;

/** Press Show topic, and answer the topic it shows. */
const show = async (): Promise<HTMLElement> => {
  await userEvent.click(screen.getByRole('button', { name: 'Show topic' }));

  return screen.getByRole('dialog', { name: 'Topic' });
};

beforeEach(() => {
  vi.mocked(useInfiniteBoardMessagesQuery).mockReturnValue({
    data: { pages: [{ rows: [boardMessageFixture()], before: null }] },
    isError: false,
    hasNextPage: false,
    isFetchingNextPage: false,
    fetchNextPage: vi.fn(),
    refetch: vi.fn(),
  } as never);
});

describe('BoardTopicPane, its topic shown over the messages when asked for', () => {
  it('offers Show topic in the list, after the topic it brings back', () => {
    renderPane();

    const button = screen.getByRole('button', { name: 'Show topic' });
    expect(scroller()).toContainElement(button);
    expect(
      screen.getByRole('heading', { level: 2 }).compareDocumentPosition(button) &
        Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
  });

  it('shows no topic over the messages until it is asked for', () => {
    renderPane();

    expect(screen.queryByRole('dialog', { name: 'Topic' })).not.toBeInTheDocument();
  });

  it('shows the topic over the messages, outside the list that scrolls, so the list stays where it is', async () => {
    renderPane(boardTopicFixture({ description: 'Thin, bendy, loud.' }));

    const shown = await show();

    expect(scroller()).not.toContainElement(shown);
    expect(
      within(shown).getByRole('heading', { level: 2, name: 'Flexi discs' })
    ).toBeInTheDocument();
    expect(within(shown).getByText('Thin, bendy, loud.')).toBeInTheDocument();
  });

  it('shows with it a description that is under the header', async () => {
    renderPane(picturedTopic());

    const shown = await show();

    expect(within(shown).getByText('One of a kind.')).toBeInTheDocument();
  });

  it('gives the shown topic the focus, so a keyboard is in it', async () => {
    renderPane();

    const shown = await show();

    expect(shown).toHaveFocus();
  });

  it('offers Show topic no more while the topic is shown', async () => {
    renderPane();

    await show();

    expect(screen.queryByRole('button', { name: 'Show topic' })).not.toBeInTheDocument();
  });

  it('has Close topic at the foot of the shown topic', async () => {
    renderPane();

    const shown = await show();

    expect(shown.lastElementChild).toContainElement(
      within(shown).getByRole('button', { name: 'Close topic' })
    );
  });

  it('takes the topic away at Close topic and gives the focus back to Show topic', async () => {
    renderPane();
    const shown = await show();

    await userEvent.click(within(shown).getByRole('button', { name: 'Close topic' }));

    await waitFor(() => expect(shown).not.toBeInTheDocument());
    expect(screen.getByRole('button', { name: 'Show topic' })).toHaveFocus();
  });

  it('takes the topic away on Escape and gives the focus back to Show topic', async () => {
    renderPane();
    const shown = await show();

    await userEvent.keyboard('{Escape}');

    await waitFor(() => expect(shown).not.toBeInTheDocument());
    expect(screen.getByRole('button', { name: 'Show topic' })).toHaveFocus();
  });

  it('puts the topic in the list out of reach while it is shown over it, so a reader meets it once', async () => {
    renderPane();
    const inTheList = screen.getByRole('heading', { level: 2, name: 'Flexi discs' });

    await show();

    expect(inTheList.closest('[inert]')).not.toBeNull();
  });

  it('has the topic in the list in reach until it is shown over it', () => {
    renderPane();

    expect(
      screen.getByRole('heading', { level: 2, name: 'Flexi discs' }).closest('[inert]')
    ).toBeNull();
  });

  it('puts the topic in the list back in reach once the shown one is closed', async () => {
    renderPane();
    const inTheList = screen.getByRole('heading', { level: 2, name: 'Flexi discs' });
    const shown = await show();

    await userEvent.click(within(shown).getByRole('button', { name: 'Close topic' }));

    await waitFor(() => expect(inTheList.closest('[inert]')).toBeNull());
  });

  it('keeps the list of messages it has when another topic is opened', () => {
    const { rerender } = renderPane();
    const list = scroller();

    rerender(pane(boardTopicFixture({ id: 'e'.repeat(24), title: 'Lathe cuts' })));

    expect(scroller()).toBe(list);
  });

  it('does not show the topic again when the reader comes back to it from another', async () => {
    const { rerender } = renderPane();
    await show();
    rerender(pane(boardTopicFixture({ id: 'e'.repeat(24), title: 'Lathe cuts' })));

    rerender(pane(boardTopicFixture()));

    expect(screen.queryByRole('dialog', { name: 'Topic' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Show topic' })).toBeInTheDocument();
  });

  it('shows no topic over the messages of another one that is opened', async () => {
    const { rerender } = renderPane();
    await show();

    rerender(pane(boardTopicFixture({ id: 'e'.repeat(24), title: 'Lathe cuts' })));

    expect(screen.queryByRole('dialog', { name: 'Topic' })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Lathe cuts' })).toBeInTheDocument();
  });
});
