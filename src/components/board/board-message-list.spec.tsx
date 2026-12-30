/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { cloneElement } from 'react';
import type { ReactNode } from 'react';

import { fireEvent, render, screen } from '@testing-library/react';

import { useInfiniteBoardMessagesQuery } from '@/hooks/queries/use-infinite-board-messages-query';
import type { BoardMessageView } from '@/lib/types/domain/board';
import { createBoardComposerWrapper } from '@/test-utils/board-composer-scene';

import { ANN, BO, TOPIC_ID, boardMessageFixture, boardViewerFixture } from './board-fixtures';
import { BoardMessageList } from './board-message-list';

vi.mock('@/hooks/queries/use-infinite-board-messages-query', () => ({
  useInfiniteBoardMessagesQuery: vi.fn(),
}));
// A thread that is shut has read nothing yet.
vi.mock('@/hooks/queries/use-board-replies-query', () => ({
  useBoardRepliesQuery: () => ({ data: undefined, isPending: true }),
}));
vi.mock('./use-board-now', () => ({ useBoardNow: () => null }));

const query = vi.mocked(useInfiniteBoardMessagesQuery);
const message = (index: number, overrides: Partial<BoardMessageView> = {}): BoardMessageView =>
  boardMessageFixture({
    id: index.toString(16).padStart(24, '0'),
    bodyHtml: `<p>Message ${index}</p>`,
    ...overrides,
  });

/** What the read answers. With no `data` it has read nothing yet. */
const answer = (state: object): void => {
  query.mockReturnValue({
    data: undefined,
    isError: false,
    hasNextPage: false,
    isFetchingNextPage: false,
    fetchNextPage: vi.fn(),
    refetch: vi.fn(),
    ...state,
  } as never);
};

/** Pages as the query holds them: the newest page first, each oldest first inside. */
const pages = (...rows: BoardMessageView[][]): object => ({
  data: { pages: rows.map((page) => ({ rows: page, before: null })) },
});

const renderList = (header?: ReactNode, before?: ReactNode) =>
  render(
    <BoardMessageList
      topicId={TOPIC_ID}
      viewer={boardViewerFixture()}
      mentionNames={['ann']}
      header={header}
      before={before}
    />,
    // The list reads from the composer what the reader posted, and its threads write in it.
    { wrapper: createBoardComposerWrapper() }
  );

beforeEach(() => {
  query.mockReset();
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

  it('lets a press on its words give the list the focus, with no place in the Tab order, so the keys that scroll it are heard on it', () => {
    answer(pages([message(1)]));

    renderList();

    const scroller = screen
      .getByRole('list', { name: 'Messages' })
      .closest('[data-board-scroller]');
    expect(scroller).toHaveAttribute('tabindex', '-1');
  });

  it('floats what it is handed over the list, outside what scrolls, so it stays as the messages go by', () => {
    answer(pages([message(1)]));

    renderList(undefined, <p>Over the messages</p>);

    const scroller = screen.getByRole('list', { name: 'Messages' }).parentElement;
    expect(scroller).not.toContainElement(screen.getByText('Over the messages'));
  });

  it('keeps what it is handed on screen while the messages load', () => {
    answer({ data: undefined });

    renderList(<h2>Flexi discs</h2>);

    expect(screen.getByRole('heading', { name: 'Flexi discs' })).toBeInTheDocument();
    expect(screen.getByRole('status', { name: 'Loading messages' })).toBeInTheDocument();
  });

  it('says where the topic starts once every message is loaded', () => {
    answer(pages([message(1)]));

    renderList();

    expect(screen.getByText('This is the start of the topic.')).toBeInTheDocument();
  });

  describe('when a message arrives while the reader has hold of the list', () => {
    const arriveFrom = (author: BoardMessageView['author']): void => {
      answer(pages([message(1)]));
      const { rerender } = renderList();
      fireEvent.touchStart(screen.getByRole('list', { name: 'Messages' }));
      answer(pages([message(1), message(2, { author })]));
      rerender(
        <BoardMessageList topicId={TOPIC_ID} viewer={boardViewerFixture()} mentionNames={[]} />
      );
    };

    it.each([
      ['by who wrote it', ANN, 'New message from ann'],
      ['from a member whose account is gone', null, 'New message from a member'],
    ])('offers it, %s', (_how, author, name) => {
      arriveFrom(author);

      expect(screen.getByRole('button', { name })).toBeInTheDocument();
    });

    it('does not offer the reader their own', () => {
      arriveFrom(BO);

      expect(screen.queryByRole('button', { name: /^New message/ })).not.toBeInTheDocument();
    });
  });

  it('does not take a reader who is playing what heads the topic to its first message', () => {
    vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(1000);
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(400);
    const listed = (
      <BoardMessageList
        topicId={TOPIC_ID}
        viewer={boardViewerFixture()}
        mentionNames={[]}
        header={<button type="button">Play</button>}
      />
    );
    answer(pages([]));
    const { rerender } = render(listed, { wrapper: createBoardComposerWrapper() });
    fireEvent.click(screen.getByRole('button', { name: 'Play' }));

    answer(pages([message(1, { author: ANN })]));
    rerender(cloneElement(listed));

    expect(screen.getByRole('button', { name: 'New message from ann' })).toBeInTheDocument();
  });

  it('says earlier messages are loading while the page before is fetched', () => {
    answer({ ...pages([message(1)]), hasNextPage: true, isFetchingNextPage: true });

    renderList();

    expect(screen.getByRole('status', { name: 'Loading earlier messages' })).toBeInTheDocument();
    expect(screen.queryByText('This is the start of the topic.')).not.toBeInTheDocument();
  });

  it('says the messages are loading', () => {
    answer({ data: undefined });

    renderList();

    expect(screen.getByRole('status', { name: 'Loading messages' })).toBeInTheDocument();
  });

  it('says nobody has written yet, and where to write', () => {
    answer(pages([]));

    renderList();

    expect(screen.getByText('No messages yet')).toBeInTheDocument();
    expect(screen.getByText('Write the first one below.')).toBeInTheDocument();
  });

  it('says the messages did not load', () => {
    answer({ isError: true });

    renderList();

    expect(screen.getByRole('alert')).toHaveTextContent('Messages did not load.');
  });

  it('says under the list that new messages are not loading, and that it is trying again', () => {
    // A topic read with nothing in it, and then a read that failed.
    answer({ ...pages([]), isError: true });

    renderList(<h2>Flexi discs</h2>);

    const line = screen.getByRole('status');
    expect(line.textContent).toBe('New messages are not loading right now. Trying again.');
    expect(screen.getByText('No messages yet')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument();
    // Outside the list that scrolls, so it shows wherever the reader is in it.
    const scroller = screen
      .getByRole('heading', { name: 'Flexi discs' })
      .closest('[data-board-scroller]');
    expect(scroller).not.toContainElement(line);
  });
});
