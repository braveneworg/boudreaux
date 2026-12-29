/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import {
  FLEXI,
  READ_FAILS,
  attachButton,
  composerField,
  draftOf,
  draftReads,
  installBoardComposerServer,
  memberWhoAttaches,
  renderBoardComposer,
  serveDraft,
} from '@/test-utils/board-composer-scene';

import { BoardComposerBar } from './board-composer-bar';
import { boardViewerFixture, boardViewerStateFixture } from './board-fixtures';

vi.mock('sonner', () => ({ toast: { error: vi.fn(), message: vi.fn() } }));
vi.mock('@/lib/actions/board-actions', () => ({}));
vi.mock('@/lib/actions/board-archive-actions', () => ({}));
vi.mock('@/lib/actions/board-moderation-actions', () => ({}));
vi.mock('@/lib/actions/board-attaching-actions', () => ({}));
vi.mock('@/lib/actions/board-attachment-actions', () => ({}));
vi.mock('@/lib/actions/submit-abuse-report-action', () => ({}));

installBoardComposerServer();

const LIMITS = 'Video up to 500 MB. Audio up to 50 MB.';
const toolbar = (): HTMLElement => screen.getByRole('toolbar', { name: 'Formatting' });

/** The button that attaches, once the bar knows that no file is waiting: the scene's own may be none. */
const attachWhenReady = async (): Promise<HTMLElement> => {
  const attach = await screen.findByRole('button', { name: 'Attach video or audio' });
  await waitFor(() => expect(attach).toBeEnabled());

  return attach;
};

describe('BoardComposerBar', () => {
  it('offers a member the field for a message in the open topic', async () => {
    renderBoardComposer({ viewerState: memberWhoAttaches('never') });

    expect(await composerField(FLEXI)).toBeInTheDocument();
  });

  it.each([
    ['a member whose attachments are held', 'held' as const],
    ['a member who attaches freely', 'freely' as const],
  ])('gives %s the way to attach, as the last tool of the toolbar', async (_who, attaches) => {
    renderBoardComposer({ viewerState: memberWhoAttaches(attaches) });
    await composerField(FLEXI);

    await waitFor(() => expect(attachButton()).toBeEnabled());
    expect(within(toolbar()).getAllByRole('button').at(-1)).toBe(attachButton());
    expect(draftReads()).toBe(1);
  });

  it('says how large a file can be when the button that attaches is pointed at', async () => {
    renderBoardComposer({ viewerState: memberWhoAttaches('freely') });
    const attach = await attachWhenReady();

    await userEvent.hover(attach);

    expect(await screen.findByRole('tooltip')).toHaveTextContent(LIMITS);
  });

  it('says how large a file can be when the keyboard reaches the button that attaches', async () => {
    renderBoardComposer({ viewerState: memberWhoAttaches('freely') });
    const attach = await attachWhenReady();
    await userEvent.click(await composerField(FLEXI));

    // Back from the field to the last tool of its toolbar.
    await userEvent.tab({ shift: true });

    expect(attach).toHaveFocus();
    expect(await screen.findByRole('tooltip')).toHaveTextContent(LIMITS);
  });

  it('says nothing of how large a file can be while the button is left alone', async () => {
    renderBoardComposer({ viewerState: memberWhoAttaches('freely') });
    await attachWhenReady();

    expect(screen.queryByText(LIMITS)).not.toBeInTheDocument();
  });

  it('keeps a waiting file and its removal under the field, with nothing to attach in the toolbar', async () => {
    serveDraft(draftOf());
    renderBoardComposer({ viewerState: memberWhoAttaches('freely') });
    await composerField(FLEXI);

    const remove = await screen.findByRole('button', { name: 'Remove demo.mp3' });

    expect(toolbar()).not.toContainElement(remove);
    expect(within(toolbar()).queryByRole('button', { name: /^Attach/ })).not.toBeInTheDocument();
  });

  it('has nothing to attach in the toolbar while the draft attachment could not be read', async () => {
    serveDraft(READ_FAILS);
    renderBoardComposer({ viewerState: memberWhoAttaches('freely') });
    await composerField(FLEXI);

    const again = await screen.findByRole('button', { name: 'Try again' });

    expect(toolbar()).not.toContainElement(again);
    expect(within(toolbar()).queryByRole('button', { name: /^Attach/ })).not.toBeInTheDocument();
  });

  it('gives a member who cannot attach no way to, and reads no draft attachment for them', async () => {
    renderBoardComposer({ viewerState: memberWhoAttaches('never') });

    await composerField(FLEXI);

    expect(attachButton()).not.toBeInTheDocument();
    expect(draftReads()).toBe(0);
  });

  it('tells a member to open a topic when none is open', () => {
    renderBoardComposer({ viewerState: memberWhoAttaches('never'), topic: null });

    expect(screen.getByText('Open a topic to write in it.')).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  });

  it('asks a guest to sign in', () => {
    renderBoardComposer({ viewerState: boardViewerStateFixture({ viewer: null }) });

    expect(screen.getByText('Sign in to take part on the board.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Sign in' })).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  });

  it('sends a member with no username to their profile', () => {
    renderBoardComposer({
      viewerState: boardViewerStateFixture({ viewer: boardViewerFixture({ username: null }) }),
    });

    expect(screen.getByRole('link', { name: 'Open your profile' })).toHaveAttribute(
      'href',
      '/profile'
    );
  });

  it('tells a removed member they can read and not write', () => {
    renderBoardComposer({
      viewerState: boardViewerStateFixture({ viewer: boardViewerFixture({ isRemoved: true }) }),
    });

    expect(
      screen.getByText('You were removed from the message board. You can still read it.')
    ).toBeInTheDocument();
  });

  it('offers nothing to press until it knows who is looking', () => {
    // Rendered directly: passing undefined to the scene would take its default.
    render(<BoardComposerBar viewerState={undefined} topic={FLEXI} mentionNames={[]} />);

    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });
});
