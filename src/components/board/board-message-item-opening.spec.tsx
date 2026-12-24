/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type { ReactElement } from 'react';

import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { useBoardRepliesQuery } from '@/hooks/queries/use-board-replies-query';
import { createBoardComposerWrapper } from '@/test-utils/board-composer-scene';

import { BO, MESSAGE_ID, boardMessageFixture, boardViewerFixture } from './board-fixtures';
import { BoardMessageItem } from './board-message-item';

/**
 * How a message opens and shuts its thread. The thread slides, so it opens
 * only once its replies are in hand: one that grew when they arrived would
 * jump in the middle of its slide. Once open it stays open until its reader
 * shuts it. The slide itself is the browser's, and is proved end to end.
 */

vi.mock('@/hooks/queries/use-board-replies-query', () => ({ useBoardRepliesQuery: vi.fn() }));
vi.mock('./use-board-actions', () => ({ useBoardActions: () => ({ post: vi.fn() }) }));
vi.mock('./use-board-now', () => ({ useBoardNow: () => null }));

const query = vi.mocked(useBoardRepliesQuery);

const REPLY = boardMessageFixture({
  id: 'e'.repeat(24),
  parentId: MESSAGE_ID,
  author: BO,
  bodyHtml: '<p>An answer</p>',
});

const answer = (state: object): void => {
  query.mockReturnValue({
    data: undefined,
    isPending: false,
    isError: false,
    refetch: vi.fn(),
    ...state,
  } as never);
};
const repliesAreLoading = (): void => answer({ isPending: true });
const repliesHaveLoaded = (): void => answer({ data: [REPLY] });
const repliesDidNotLoad = (): void => answer({ isError: true });

/** A message with one reply. Built anew each time, so a second render reads the query again. */
const item = (): ReactElement => (
  <BoardMessageItem
    message={boardMessageFixture({ replyCount: 1 })}
    viewer={boardViewerFixture()}
    mentionNames={[]}
  />
);

/** Draw the message inside the composer, which a thread's reply field writes in. */
const renderItem = () => render(item(), { wrapper: createBoardComposerWrapper() });

const toggle = (): HTMLElement => screen.getByRole('button', { name: '1 reply' });
const press = (): Promise<void> => userEvent.click(toggle());
const thread = (): HTMLElement | null => screen.queryByRole('group', { name: 'Replies to @ann' });

beforeEach(() => {
  query.mockReset();
  repliesHaveLoaded();
});

describe('BoardMessageItem, opening and shutting its thread', () => {
  it('reads no replies until the thread is asked for', () => {
    renderItem();

    expect(query.mock.calls).toEqual([[MESSAGE_ID, { enabled: false }]]);
  });

  it('reads the message’s replies once its button is pressed', async () => {
    renderItem();

    await press();

    expect(query.mock.calls.at(-1)).toEqual([MESSAGE_ID, { enabled: true }]);
  });

  describe('while its replies are read', () => {
    beforeEach(async () => {
      repliesAreLoading();
      renderItem();
      await press();
    });

    it('keeps the thread shut, so it opens at its full height', () => {
      expect(thread()).not.toBeInTheDocument();
    });

    it('does not say the thread is open', () => {
      expect(toggle()).toHaveAttribute('aria-expanded', 'false');
    });

    it('says the replies are loading', () => {
      expect(screen.getByRole('status')).toHaveTextContent('Loading replies');
    });

    it('marks its button busy', () => {
      expect(toggle()).toHaveAttribute('aria-busy', 'true');
    });
  });

  describe('once its replies are read', () => {
    beforeEach(async () => {
      renderItem();
      await press();
    });

    it('no longer says they are loading', () => {
      expect(screen.queryByRole('status')).not.toBeInTheDocument();
    });

    it('no longer marks its button busy', () => {
      expect(toggle()).toHaveAttribute('aria-busy', 'false');
    });
  });

  it('opens the thread once its replies arrive', async () => {
    repliesAreLoading();
    const { rerender } = renderItem();
    await press();

    repliesHaveLoaded();
    rerender(item());

    expect(thread()).toBeInTheDocument();
  });

  it('stops waiting when its button is pressed again before they arrive', async () => {
    repliesAreLoading();
    const { rerender } = renderItem();
    await press();
    await press();

    repliesHaveLoaded();
    rerender(item());

    expect(thread()).not.toBeInTheDocument();
  });

  describe('when an open thread’s replies are asked for again', () => {
    // Asking again after a failure leaves the read with no replies and pending, as at first.
    beforeEach(async () => {
      repliesDidNotLoad();
      const { rerender } = renderItem();
      await press();
      repliesAreLoading();
      rerender(item());
    });

    it('stays open', () => {
      expect(thread()).toBeInTheDocument();
    });

    it('says in the thread that they are loading', () => {
      const open = screen.getByRole('group', { name: 'Replies to @ann' });

      expect(within(open).getByRole('status', { name: 'Loading replies' })).toBeInTheDocument();
    });

    it('offers no field for a reply until they are read', () => {
      const open = screen.getByRole('group', { name: 'Replies to @ann' });

      expect(within(open).queryByRole('textbox')).not.toBeInTheDocument();
    });
  });

  describe('when its button is pressed again', () => {
    beforeEach(async () => {
      renderItem();
      await press();
      await press();
    });

    it('shuts the thread', () => {
      expect(thread()).not.toBeInTheDocument();
    });

    it('says the thread is shut', () => {
      expect(toggle()).toHaveAttribute('aria-expanded', 'false');
    });

    it('stops reading the replies', () => {
      expect(query.mock.calls.at(-1)).toEqual([MESSAGE_ID, { enabled: false }]);
    });
  });
});
