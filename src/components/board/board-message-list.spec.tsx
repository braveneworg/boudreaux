/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type { ReactNode } from 'react';

import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { useInfiniteBoardMessagesQuery } from '@/hooks/queries/use-infinite-board-messages-query';
import type { BoardMessageView } from '@/lib/types/domain/board';
import { createBoardComposerWrapper } from '@/test-utils/board-composer-scene';

import { TOPIC_ID, boardMessageFixture, boardViewerFixture } from './board-fixtures';
import { BoardMessageList } from './board-message-list';

vi.mock('@/hooks/queries/use-infinite-board-messages-query', () => ({
  useInfiniteBoardMessagesQuery: vi.fn(),
}));
// A thread that is shut has read nothing yet.
vi.mock('@/hooks/queries/use-board-replies-query', () => ({
  useBoardRepliesQuery: () => ({ data: undefined, isPending: true }),
}));
vi.mock('./use-board-actions', () => ({ useBoardActions: () => ({}) }));
vi.mock('./use-board-now', () => ({ useBoardNow: () => null }));

const query = vi.mocked(useInfiniteBoardMessagesQuery);
const refetch = vi.fn();

const message = (index: number, overrides: Partial<BoardMessageView> = {}): BoardMessageView =>
  boardMessageFixture({
    id: index.toString(16).padStart(24, '0'),
    bodyHtml: `<p>Message ${index}</p>`,
    ...overrides,
  });

const answer = (state: object): void => {
  query.mockReturnValue({
    data: undefined,
    isPending: false,
    isError: false,
    hasNextPage: false,
    isFetchingNextPage: false,
    fetchNextPage: vi.fn(),
    refetch,
    ...state,
  } as never);
};

/** Pages as the query holds them: the newest page first, each oldest first inside. */
const pages = (...rows: BoardMessageView[][]): object => ({
  data: { pages: rows.map((page) => ({ rows: page, before: null })) },
});

const renderList = (header?: ReactNode) =>
  render(
    <BoardMessageList
      topicId={TOPIC_ID}
      viewer={boardViewerFixture()}
      mentionNames={['ann']}
      header={header}
    />,
    // The list reads from the composer what the reader posted, and its threads write in it.
    { wrapper: createBoardComposerWrapper() }
  );

beforeEach(() => {
  query.mockReset();
  refetch.mockReset();
});

describe('BoardMessageList', () => {
  it('asks for the open topic’s messages', () => {
    answer(pages([]));

    renderList();

    expect(query.mock.calls.at(-1)?.[0]).toBe(TOPIC_ID);
  });

  it('lists the messages oldest first, the newest at the bottom', () => {
    answer(pages([message(3), message(4)], [message(1), message(2)]));

    renderList();

    expect(screen.getAllByText(/^Message \d$/).map(({ textContent }) => textContent)).toEqual([
      'Message 1',
      'Message 2',
      'Message 3',
      'Message 4',
    ]);
  });

  it('gives each message its thread', () => {
    answer(pages([message(1, { replyCount: 2 })]));

    renderList();

    expect(screen.getByRole('button', { name: '2 replies' })).toBeInTheDocument();
  });

  it('shows what it is handed above the messages, in the list that scrolls, so both scroll as one', () => {
    answer(pages([message(1)]));

    renderList(<h2>Flexi discs</h2>);

    const scroller = screen.getByRole('list', { name: 'Messages' }).parentElement;
    expect(scroller).toContainElement(screen.getByRole('heading', { name: 'Flexi discs' }));
  });

  it('keeps what it is handed on screen while the messages load', () => {
    answer({ isPending: true });

    renderList(<h2>Flexi discs</h2>);

    expect(screen.getByRole('heading', { name: 'Flexi discs' })).toBeInTheDocument();
    expect(screen.getByRole('status', { name: 'Loading messages' })).toBeInTheDocument();
  });

  it('says where the topic starts once every message is loaded', () => {
    answer(pages([message(1)]));

    renderList();

    expect(screen.getByText('This is the start of the topic.')).toBeInTheDocument();
  });

  it('says earlier messages are loading while the page before is fetched', () => {
    answer({ ...pages([message(1)]), hasNextPage: true, isFetchingNextPage: true });

    renderList();

    expect(screen.getByRole('status', { name: 'Loading earlier messages' })).toBeInTheDocument();
    expect(screen.queryByText('This is the start of the topic.')).not.toBeInTheDocument();
  });

  it('says the messages are loading', () => {
    answer({ isPending: true });

    renderList();

    expect(screen.getByRole('status', { name: 'Loading messages' })).toBeInTheDocument();
  });

  it('says nobody has written yet, and where to write', () => {
    answer(pages([]));

    renderList();

    expect(screen.getByText('No messages yet')).toBeInTheDocument();
    expect(screen.getByText('Write the first one below.')).toBeInTheDocument();
  });

  it('says the messages did not load, and asks again on request', async () => {
    answer({ isError: true });

    renderList();
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));

    expect(screen.getByRole('alert')).toHaveTextContent('Messages did not load.');
    expect(refetch).toHaveBeenCalledTimes(1);
  });

  it('keeps the messages it has when a refresh fails, and says new ones are not loading', () => {
    answer({ ...pages([message(1)]), isError: true });

    renderList();

    expect(screen.getByText('Message 1')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(
      'New messages are not loading right now. Trying again.'
    );
  });

  it('says nothing about loading while its refreshes work', () => {
    answer(pages([message(1)]));

    renderList();

    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });
});
