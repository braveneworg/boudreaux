/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { toast } from 'sonner';

import { postBoardMessageAction } from '@/lib/actions/board-actions';
import {
  FLEXI,
  ZINES,
  installBoardComposerServer,
  memberWhoAttaches,
  renderBoardComposer,
  serveBoardRead,
  writeAndSend,
} from '@/test-utils/board-composer-scene';
import { finishBoardGlide, installBoardScrollLayout } from '@/test-utils/board-scroll-harness';

import { useBoardComposerField, useBoardPostedCount } from './board-composer';
import { MESSAGE_ID, boardMessageFixture, boardViewerFixture } from './board-fixtures';
import { BoardMessageList } from './board-message-list';

vi.mock('sonner', () => ({ toast: { error: vi.fn(), message: vi.fn() } }));
vi.mock('@/lib/actions/board-actions', () => ({ postBoardMessageAction: vi.fn() }));
vi.mock('@/lib/actions/board-archive-actions', () => ({}));
vi.mock('@/lib/actions/board-moderation-actions', () => ({}));
vi.mock('@/lib/actions/board-attaching-actions', () => ({}));
vi.mock('@/lib/actions/board-attachment-actions', () => ({}));
vi.mock('@/lib/actions/submit-abuse-report-action', () => ({}));

const post = vi.mocked(postBoardMessageAction);
const POSTED = { success: true as const, data: boardMessageFixture() };
const TOO_FAST = 'You are posting too fast. Wait a minute and try again.';
const REFUSED = { success: false as const, error: TOO_FAST, code: 'LIMIT_EXCEEDED' as const };
const MEMBER = memberWhoAttaches('never');

/** How many of their own messages the composer says the member posted, in each topic. */
const Posted = () => (
  <output>{`${useBoardPostedCount(FLEXI.id)} in Flexi discs, ${useBoardPostedCount(ZINES.id)} in Zine swap`}</output>
);

/** A reply written and sent through the composer's interface, as a thread's reply field does. */
const ReplyTwice = () => {
  const field = useBoardComposerField({ topicId: FLEXI.id, parentId: MESSAGE_ID });

  return (
    <button
      type="button"
      onClick={() => {
        field.write('<p>Same here.</p>');
        void field.send();
        void field.send();
      }}
    >
      Reply twice
    </button>
  );
};

/** A reply written, taken back and sent, as a member who empties the field and presses Reply. */
const ReplyTakenBack = () => {
  const field = useBoardComposerField({ topicId: FLEXI.id, parentId: MESSAGE_ID });

  return (
    <button
      type="button"
      onClick={() => {
        field.write('<p>Same here.</p>');
        field.write('');
        void field.send();
      }}
    >
      Take back and reply
    </button>
  );
};

installBoardComposerServer();
// A unit DOM lays nothing out: the list is 1000 high in a window of 400, so its bottom is at 600.
installBoardScrollLayout();

beforeEach(() => {
  post.mockReset().mockResolvedValue(POSTED);
  vi.mocked(toast.message).mockReset();
});

describe('what the composer says was posted', () => {
  it('counts the member’s message in the topic it was posted in, and in no other', async () => {
    renderBoardComposer({ viewerState: MEMBER, beside: <Posted /> });
    expect(screen.getByRole('status')).toHaveTextContent('0 in Flexi discs, 0 in Zine swap');

    await writeAndSend();

    await waitFor(() =>
      expect(screen.getByRole('status')).toHaveTextContent('1 in Flexi discs, 0 in Zine swap')
    );
  });

  it('counts no message that was refused', async () => {
    post.mockResolvedValueOnce(REFUSED);
    renderBoardComposer({ viewerState: MEMBER, beside: <Posted /> });

    await writeAndSend();
    await screen.findByRole('alert');

    expect(screen.getByRole('status')).toHaveTextContent('0 in Flexi discs, 0 in Zine swap');
  });

  it('posts a reply under its message once, and counts it as no message of the topic’s own', async () => {
    renderBoardComposer({
      viewerState: MEMBER,
      beside: (
        <>
          <Posted />
          <ReplyTwice />
        </>
      ),
    });

    await userEvent.click(screen.getByRole('button', { name: 'Reply twice' }));

    await waitFor(() =>
      expect(post.mock.calls).toEqual([
        [{ topicId: FLEXI.id, parentId: MESSAGE_ID, bodyHtml: '<p>Same here.</p>' }],
      ])
    );
    expect(screen.getByRole('status')).toHaveTextContent('0 in Flexi discs, 0 in Zine swap');
  });

  it('posts nothing once what was written is taken back', async () => {
    renderBoardComposer({ viewerState: MEMBER, beside: <ReplyTakenBack /> });

    await userEvent.click(screen.getByRole('button', { name: 'Take back and reply' }));

    expect(post).not.toHaveBeenCalled();
  });

  it('scrolls the topic’s messages to the newest once the member posts in it', async () => {
    serveBoardRead('/api/board/messages', {
      rows: [boardMessageFixture({ topicId: FLEXI.id })],
      before: null,
    });
    renderBoardComposer({
      viewerState: MEMBER,
      beside: (
        <div data-testid="messages">
          <BoardMessageList topicId={FLEXI.id} viewer={boardViewerFixture()} mentionNames={[]} />
        </div>
      ),
    });
    await screen.findByText('Rain damage is just provenance.');
    const list =
      screen.getByRole('list', { name: 'Messages' }).closest('[data-board-scroller]') ??
      document.body;
    // The member scrolls up to read: nothing but their own post brings them back down.
    list.scrollTop = 100;
    fireEvent.scroll(list);

    await writeAndSend();

    await waitFor(() => {
      finishBoardGlide();
      expect(list.scrollTop).toBe(600);
    });
  });
});
