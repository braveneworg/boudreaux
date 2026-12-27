/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { toast } from 'sonner';

import { postBoardMessageAction } from '@/lib/actions/board-actions';
import {
  FLEXI,
  ZINES,
  composerField,
  installBoardComposerServer,
  memberWhoAttaches,
  mention,
  renderBoardComposer,
  sendButton,
  writeAndSend,
} from '@/test-utils/board-composer-scene';

import { boardMessageFixture } from './board-fixtures';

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
const TO_FLEXI = { topicId: FLEXI.id, parentId: null, bodyHtml: '<p>@bo </p>' };

type Answer = Awaited<ReturnType<typeof postBoardMessageAction>>;

/** A post the test answers itself, so it can look at the message on its way. */
const heldPost = () => {
  const held = Promise.withResolvers<Answer>();
  post.mockImplementationOnce(() => held.promise);

  return held;
};

installBoardComposerServer();

beforeEach(() => {
  post.mockReset().mockResolvedValue(POSTED);
  vi.mocked(toast.message).mockReset();
});

describe('sending what is written in the composer', () => {
  it('posts it to the open topic', async () => {
    renderBoardComposer({ viewerState: MEMBER });

    await writeAndSend();

    expect(post.mock.calls).toEqual([[TO_FLEXI]]);
  });

  it('empties the field once it is posted, and puts the caret back for the next message', async () => {
    renderBoardComposer({ viewerState: MEMBER });

    await writeAndSend();

    await waitFor(async () => expect(await composerField()).toHaveTextContent(''));
    expect(await composerField()).toHaveFocus();
    expect(sendButton()).toBeDisabled();
  });

  it('leaves nothing written for the topic once it is posted', async () => {
    const { show } = renderBoardComposer({ viewerState: MEMBER });
    await writeAndSend();
    await waitFor(async () => expect(await composerField()).toHaveTextContent(''));

    show({ topic: ZINES });
    await composerField(ZINES);
    show({ topic: FLEXI });

    expect((await composerField(FLEXI)).textContent).toBe('');
  });

  it('keeps what was written when it is refused, and says why', async () => {
    post.mockResolvedValueOnce(REFUSED);
    renderBoardComposer({ viewerState: MEMBER });

    await writeAndSend();

    expect(await screen.findByRole('alert')).toHaveTextContent(TOO_FAST);
    expect(await composerField()).toHaveTextContent('@bo');
    expect(await composerField()).toHaveFocus();
  });

  it('still says why it was refused after the member has read another topic', async () => {
    post.mockResolvedValueOnce(REFUSED);
    const { show } = renderBoardComposer({ viewerState: MEMBER });
    await writeAndSend();
    await screen.findByRole('alert');

    show({ topic: ZINES });
    await composerField(ZINES);
    show({ topic: FLEXI });

    expect(await screen.findByRole('alert')).toHaveTextContent(TOO_FAST);
  });

  it('says nothing of a refusal in a topic it was not sent from', async () => {
    post.mockResolvedValueOnce(REFUSED);
    const { show } = renderBoardComposer({ viewerState: MEMBER });
    await writeAndSend();
    await screen.findByRole('alert');

    show({ topic: ZINES });
    await composerField(ZINES);

    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('holds the field read-only, and Send busy, while it is on its way', async () => {
    const held = heldPost();
    renderBoardComposer({ viewerState: MEMBER });

    await writeAndSend();

    expect(await composerField()).toHaveAttribute('contenteditable', 'false');
    expect(sendButton()).toBeDisabled();
    expect(sendButton()).toHaveAttribute('aria-busy', 'true');
    held.resolve(POSTED);
    await waitFor(async () =>
      expect(await composerField()).toHaveAttribute('contenteditable', 'true')
    );
  });

  it.each([
    ['Command', 'Meta'],
    ['Control', 'Control'],
  ])('sends on %s+Enter from the field', async (_name, key) => {
    renderBoardComposer({ viewerState: MEMBER });
    const field = await composerField();
    await mention('bo');

    field.focus();
    await userEvent.keyboard(`{${key}>}{Enter}{/${key}}`);

    await waitFor(() => expect(post.mock.calls).toEqual([[TO_FLEXI]]));
  });

  it('sends once however many times it is asked to while it is on its way', async () => {
    const held = heldPost();
    renderBoardComposer({ viewerState: MEMBER });
    const field = await composerField();
    await mention('bo');

    field.focus();
    await userEvent.keyboard('{Control>}{Enter}{Enter}{/Control}');
    held.resolve(POSTED);

    await waitFor(() => expect(field).toHaveTextContent(''));
    expect(post).toHaveBeenCalledTimes(1);
  });

  it('sends nothing while nothing is written', async () => {
    renderBoardComposer({ viewerState: MEMBER });
    const field = await composerField();

    field.focus();
    await userEvent.keyboard('{Control>}{Enter}{/Control}');

    expect(sendButton()).toBeDisabled();
    expect(post).not.toHaveBeenCalled();
  });

  it('tells the author when their message is held for a moderator', async () => {
    post.mockResolvedValueOnce({
      success: true,
      data: boardMessageFixture({ status: 'HELD' }),
    });
    renderBoardComposer({ viewerState: MEMBER });

    await writeAndSend();

    await waitFor(() =>
      expect(vi.mocked(toast.message).mock.calls).toEqual([
        ['A moderator will look at your message before anyone else can see it.'],
      ])
    );
  });

  it('tells the author nothing of a moderator when their message is public', async () => {
    renderBoardComposer({ viewerState: MEMBER });

    await writeAndSend();
    await waitFor(async () => expect(await composerField()).toHaveTextContent(''));

    expect(toast.message).not.toHaveBeenCalled();
  });

  it('leaves another topic’s words alone when it is posted after the member opened that topic', async () => {
    const held = heldPost();
    const { show } = renderBoardComposer({ viewerState: MEMBER });
    await writeAndSend();

    show({ topic: ZINES });
    await composerField(ZINES);
    await mention('ann');
    held.resolve(POSTED);
    await waitFor(() => expect(sendButton()).toBeEnabled());

    expect(await composerField(ZINES)).toHaveTextContent('@ann');
    show({ topic: FLEXI });
    expect((await composerField(FLEXI)).textContent).toBe('');
  });
});
