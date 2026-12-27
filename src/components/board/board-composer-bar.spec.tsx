/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { render, screen, waitFor } from '@testing-library/react';

import {
  FLEXI,
  attachButton,
  composerField,
  draftReads,
  installBoardComposerServer,
  memberWhoAttaches,
  renderBoardComposer,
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

describe('BoardComposerBar', () => {
  it('offers a member the field for a message in the open topic', async () => {
    renderBoardComposer({ viewerState: memberWhoAttaches('never') });

    expect(await composerField(FLEXI)).toBeInTheDocument();
  });

  it.each([
    ['a member whose attachments are held', 'held' as const],
    ['a member who attaches freely', 'freely' as const],
  ])('gives %s the way to attach, under the field', async (_who, attaches) => {
    renderBoardComposer({ viewerState: memberWhoAttaches(attaches) });
    await composerField(FLEXI);

    await waitFor(() => expect(attachButton()).toBeEnabled());
    expect(draftReads()).toBe(1);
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
