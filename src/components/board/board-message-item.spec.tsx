/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type { ReactNode } from 'react';

import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { toast } from 'sonner';

import { useBoardRepliesQuery } from '@/hooks/queries/use-board-replies-query';
import { postBoardMessageAction } from '@/lib/actions/board-actions';
import type { BoardMessageView, BoardViewer } from '@/lib/types/domain/board';
import { createBoardComposerWrapper } from '@/test-utils/board-composer-scene';
import { fakeAction } from '@/test-utils/fake-action';

import {
  BO,
  MESSAGE_ID,
  TOPIC_ID,
  boardMessageFixture,
  boardViewerFixture,
} from './board-fixtures';
import { BoardMessageItem } from './board-message-item';

vi.mock('@/hooks/queries/use-board-replies-query', () => ({ useBoardRepliesQuery: vi.fn() }));
vi.mock('@/lib/actions/board-actions', () => ({ postBoardMessageAction: vi.fn() }));
vi.mock('./use-board-now', () => ({ useBoardNow: () => null }));
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn(), message: vi.fn() } }));
// The real picker loads its emoji on demand; one emoji is enough to write with.
vi.mock('@/components/board/board-emoji-picker', () => ({
  BoardEmojiPicker: ({
    trigger,
    onSelect,
  }: {
    trigger: ReactNode;
    onSelect: (emoji: string) => void;
  }) => <span onClickCapture={() => onSelect('🎉')}>{trigger}</span>,
}));

const query = vi.mocked(useBoardRepliesQuery);
const post = fakeAction(postBoardMessageAction);

const reply = (index: number): BoardMessageView =>
  boardMessageFixture({
    id: index.toString(16).padStart(24, '0'),
    parentId: MESSAGE_ID,
    author: BO,
    bodyHtml: `<p>Reply ${index}</p>`,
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

const renderItem = (
  overrides: Partial<BoardMessageView> = {},
  viewer: BoardViewer | null = boardViewerFixture()
) =>
  render(
    <BoardMessageItem
      message={boardMessageFixture(overrides)}
      viewer={viewer}
      mentionNames={['ann', 'bo']}
    />,
    // A thread's reply field writes in the composer.
    { wrapper: createBoardComposerWrapper() }
  );

const open = (name: string): Promise<void> => userEvent.click(screen.getByRole('button', { name }));

const writeAndReply = async (): Promise<void> => {
  await waitFor(() => screen.getByRole('textbox', { name: 'Reply to @ann' }));
  await userEvent.click(screen.getByRole('button', { name: 'Emoji' }));
  // Two buttons say Reply: the one that opened the thread, then the field's own.
  await userEvent.click(screen.getAllByRole('button', { name: 'Reply' })[1]);
};

beforeEach(() => {
  post.mockReset();
  query.mockReset();
  vi.mocked(toast.message).mockReset();
  answer({ data: [] });
});

describe('BoardMessageItem', () => {
  it('opens the thread on its replies, oldest first', async () => {
    answer({ data: [reply(1), reply(2)] });
    renderItem({ replyCount: 2 });

    await open('2 replies');

    expect(screen.getByRole('button', { name: '2 replies' })).toHaveAttribute(
      'aria-expanded',
      'true'
    );
    expect(query.mock.calls.at(-1)?.[0]).toBe(MESSAGE_ID);
    expect(screen.getAllByText(/^Reply \d$/).map(({ textContent }) => textContent)).toEqual([
      'Reply 1',
      'Reply 2',
    ]);
  });

  it('offers Reply on a message nobody has answered, and opens the reply field', async () => {
    renderItem();

    await open('Reply');

    expect(await screen.findByRole('textbox', { name: 'Reply to @ann' })).toBeInTheDocument();
  });

  it('names the open thread, so its Reply button is told from the one that opened it', async () => {
    renderItem();

    await open('Reply');

    const thread = screen.getByRole('group', { name: 'Replies to @ann' });
    expect(await within(thread).findByRole('button', { name: 'Reply' })).toBeDisabled();
  });

  it('posts a reply under the message', async () => {
    post.mockResolvedValueOnce({ success: true, data: reply(1) });
    renderItem();

    await open('Reply');
    await writeAndReply();

    await waitFor(() =>
      expect(post.mock.calls).toEqual([
        [{ topicId: TOPIC_ID, parentId: MESSAGE_ID, bodyHtml: '<p>🎉</p>' }],
      ])
    );
  });

  it('says why a reply was refused, under the field', async () => {
    post.mockResolvedValueOnce({ success: false, error: 'That message is gone.' });
    renderItem();

    await open('Reply');
    await writeAndReply();

    expect(await screen.findByRole('alert')).toHaveTextContent('That message is gone.');
  });

  it('tells the author when their reply is held for a moderator', async () => {
    post.mockResolvedValueOnce({ success: true, data: { ...reply(1), status: 'HELD' } });
    renderItem();

    await open('Reply');
    await writeAndReply();

    await waitFor(() =>
      expect(vi.mocked(toast.message).mock.calls).toEqual([
        ['A moderator will look at your message before anyone else can see it.'],
      ])
    );
  });

  it('says the replies did not load', async () => {
    answer({ isError: true });
    renderItem({ replyCount: 2 });

    await open('2 replies');

    expect(screen.getByRole('alert')).toHaveTextContent('Replies did not load.');
  });

  it('says under the replies that new ones are not loading, and that it is trying again', async () => {
    answer({ data: [reply(1)], isError: true });
    renderItem({ replyCount: 1 });

    await open('1 reply');

    const thread = screen.getByRole('group', { name: 'Replies to @ann' });
    const line = within(thread).getByRole('status');
    expect(line.textContent).toBe('New replies are not loading right now. Trying again.');
    expect(within(thread).queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument();
    // In the thread, between its replies and the field for a new one.
    const following = Node.DOCUMENT_POSITION_FOLLOWING;
    const field = await within(thread).findByRole('textbox', { name: 'Reply to @ann' });
    expect(within(thread).getByText('Reply 1').compareDocumentPosition(line)).toBe(following);
    expect(line.compareDocumentPosition(field)).toBe(following);
  });

  it('shows a guest the way to sign in where the reply field would be', async () => {
    renderItem({}, null);

    await open('Reply');

    expect(screen.getByText('Sign in to take part on the board.')).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  });

  it('says a thread is full once it holds 100 replies', async () => {
    answer({ data: Array.from({ length: 100 }, (_, index) => reply(index)) });
    renderItem({ replyCount: 100 });

    await open('100 replies');

    expect(
      screen.getByText('This thread is full. Post a new message to keep the conversation going.')
    ).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  });

  it('offers no thread on a message that is not public yet', () => {
    renderItem({ status: 'HELD', hasLink: true });

    expect(screen.queryByRole('button', { name: 'Reply' })).not.toBeInTheDocument();
  });

  it('keeps the replies under a hidden message, and takes no new one', async () => {
    answer({ data: [reply(1)] });
    renderItem({ hidden: true, author: null, bodyHtml: '', replyCount: 1 });

    await open('1 reply');

    expect(screen.getByText('Reply 1')).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  });
});
