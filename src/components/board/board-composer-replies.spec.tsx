/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { postBoardMessageAction } from '@/lib/actions/board-actions';
import {
  FLEXI,
  ZINES,
  composerField,
  installBoardComposerServer,
  memberWhoAttaches,
  renderBoardComposer,
  serveBoardRead,
} from '@/test-utils/board-composer-scene';

import { MESSAGE_ID, boardMessageFixture, boardViewerFixture } from './board-fixtures';
import { BoardMessageItem } from './board-message-item';

vi.mock('sonner', () => ({ toast: { error: vi.fn(), message: vi.fn() } }));
vi.mock('@/lib/actions/board-actions', () => ({ postBoardMessageAction: vi.fn() }));
vi.mock('@/lib/actions/board-archive-actions', () => ({}));
vi.mock('@/lib/actions/board-moderation-actions', () => ({}));
vi.mock('@/lib/actions/board-attaching-actions', () => ({}));
vi.mock('@/lib/actions/board-attachment-actions', () => ({}));
vi.mock('@/lib/actions/submit-abuse-report-action', () => ({}));

const post = vi.mocked(postBoardMessageAction);
const GONE = 'That message is gone.';

/** The board on a topic with one message nobody has answered, and the bar under it. */
const openBoard = () => {
  serveBoardRead(`/api/board/messages/${MESSAGE_ID}/replies`, []);

  return renderBoardComposer({
    viewerState: memberWhoAttaches('never'),
    beside: (
      <BoardMessageItem
        message={boardMessageFixture({ topicId: FLEXI.id })}
        viewer={boardViewerFixture()}
        mentionNames={['ann', 'bo']}
      />
    ),
  });
};

/** The button on the message that opens its thread, and shuts it again. */
const toggleThread = (): Promise<void> =>
  userEvent.click(screen.getAllByRole('button', { name: 'Reply' })[0]);

const thread = (): Promise<HTMLElement> => screen.findByRole('group', { name: 'Replies to @ann' });

const replyField = async (): Promise<HTMLElement> =>
  within(await thread()).findByRole('textbox', { name: 'Reply to @ann' });

/** Open the thread and write `@bo` in its reply field with the toolbar. */
const openAndWrite = async (): Promise<void> => {
  await toggleThread();
  await replyField();
  await userEvent.click(within(await thread()).getByRole('button', { name: 'Mention someone' }));
  await userEvent.click(await screen.findByRole('menuitem', { name: '@bo' }));
};

const pressReply = async (): Promise<void> =>
  userEvent.click(within(await thread()).getByRole('button', { name: 'Reply' }));

const shutAndOpenAgain = async (): Promise<void> => {
  await toggleThread();
  await waitFor(() =>
    expect(screen.queryByRole('textbox', { name: 'Reply to @ann' })).not.toBeInTheDocument()
  );
  await toggleThread();
};

installBoardComposerServer();

beforeEach(() => {
  post.mockReset().mockResolvedValue({
    success: true,
    data: boardMessageFixture({ topicId: FLEXI.id, parentId: MESSAGE_ID }),
  });
});

describe('what is written in a reply field', () => {
  it('stays with its thread while the thread is shut', async () => {
    openBoard();
    await openAndWrite();

    await shutAndOpenAgain();

    expect((await replyField()).textContent).toBe('@bo ');
  });

  it('is not carried into the field for a message of the topic’s own', async () => {
    const { show } = openBoard();
    await openAndWrite();

    // The bar's editor is made again for the topic, from what the composer holds for it.
    show({ topic: ZINES });
    await composerField(ZINES);
    show({ topic: FLEXI });

    expect((await composerField(FLEXI)).textContent).toBe('');
  });

  it('is posted under the message, and the field is emptied for the next reply', async () => {
    openBoard();
    await openAndWrite();

    await pressReply();

    await waitFor(async () => expect(await replyField()).toHaveTextContent(''));
    expect(post.mock.calls).toEqual([
      [{ topicId: FLEXI.id, parentId: MESSAGE_ID, bodyHtml: '<p>@bo </p>' }],
    ]);
  });

  it('is gone from its thread once it is posted', async () => {
    openBoard();
    await openAndWrite();
    await pressReply();
    await waitFor(async () => expect(await replyField()).toHaveTextContent(''));

    await shutAndOpenAgain();

    expect((await replyField()).textContent).toBe('');
  });

  it('stays, with the reason, when the reply is refused', async () => {
    post.mockResolvedValueOnce({ success: false, error: GONE, code: 'NOT_FOUND' });
    openBoard();
    await openAndWrite();

    await pressReply();

    expect(await within(await thread()).findByRole('alert')).toHaveTextContent(GONE);
    expect(await replyField()).toHaveTextContent('@bo');
  });
});
