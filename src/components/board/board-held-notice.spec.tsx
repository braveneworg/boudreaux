/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { toast } from 'sonner';

import { boardQuestion, pendingAction, pressAndConfirm } from '@/test-utils/press-and-confirm';

import { MESSAGE_ID, boardMessageFixture, boardViewerFixture } from './board-fixtures';
import { BoardHeldNotice } from './board-held-notice';

const actions = vi.hoisted(() => ({ decide: vi.fn() }));

vi.mock('./use-board-actions', () => ({ useBoardActions: () => actions }));
vi.mock('sonner', () => ({ toast: { error: vi.fn() } }));

const moderator = boardViewerFixture({ isModerator: true });

const renderHeld = (): void => {
  render(
    <BoardHeldNotice
      message={boardMessageFixture({ status: 'HELD', hasLink: true })}
      viewer={moderator}
    />
  );
};

beforeEach(() => {
  actions.decide.mockReset();
  actions.decide.mockResolvedValue({ success: true, data: {} });
  vi.mocked(toast.error).mockReset();
});

describe('BoardHeldNotice, a moderator deciding on a held message', () => {
  it('says who else can see the message until it is approved', () => {
    renderHeld();

    expect(
      screen.getByText(
        'Has a link. Only ann and moderators can see this until a moderator approves it.'
      )
    ).toBeInTheDocument();
  });

  it('asks before approving, saying everyone will see the message', async () => {
    renderHeld();

    await userEvent.click(screen.getByRole('button', { name: 'Approve' }));

    expect(
      screen.getByRole('alertdialog', { name: 'Approve this message?' })
    ).toHaveAccessibleDescription('Everyone on the board will be able to see it.');
  });

  it('asks before removing, saying only its author will still see the message', async () => {
    renderHeld();

    await userEvent.click(screen.getByRole('button', { name: 'Remove' }));

    expect(
      screen.getByRole('alertdialog', { name: 'Remove this message?' })
    ).toHaveAccessibleDescription('Only ann will see it, marked as not approved.');
  });

  it.each(['Approve', 'Remove'])('decides nothing when %s is only pressed', async (control) => {
    renderHeld();

    await userEvent.click(screen.getByRole('button', { name: control }));

    expect(actions.decide).not.toHaveBeenCalled();
  });

  it('decides nothing when the moderator cancels', async () => {
    renderHeld();
    await userEvent.click(screen.getByRole('button', { name: 'Approve' }));

    await userEvent.click(within(boardQuestion()).getByRole('button', { name: 'Cancel' }));

    expect(actions.decide).not.toHaveBeenCalled();
  });

  it('approves the message once the moderator says yes', async () => {
    renderHeld();

    await pressAndConfirm('Approve', 'Approve');

    expect(actions.decide.mock.calls).toEqual([[{ messageId: MESSAGE_ID, status: 'APPROVED' }]]);
  });

  it('removes the message once the moderator says yes', async () => {
    renderHeld();

    await pressAndConfirm('Remove', 'Remove');

    expect(actions.decide.mock.calls).toEqual([[{ messageId: MESSAGE_ID, status: 'REMOVED' }]]);
  });

  it('gives focus back to the button that asked, once a refused decision has freed it', async () => {
    const { running, settle } = pendingAction();
    actions.decide.mockReturnValue(running.then(() => ({ success: false, error: 'Gone.' })));
    renderHeld();
    await pressAndConfirm('Remove', 'Remove');

    settle();

    // The question's own yes is named Remove too, and is the one a role query
    // finds while the question is up: wait for the question to go.
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    await waitFor(() => expect(screen.getByRole('button', { name: 'Remove' })).toHaveFocus());
  });

  it('says why a decision was refused', async () => {
    actions.decide.mockResolvedValue({ success: false, error: 'That message is gone.' });
    renderHeld();

    await pressAndConfirm('Remove', 'Remove');

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('That message is gone.'));
  });
});

describe('BoardHeldNotice, a message a moderator did not approve', () => {
  it('says its author alone can see it, to anyone else it is still shown to', () => {
    render(
      <BoardHeldNotice message={boardMessageFixture({ status: 'REMOVED' })} viewer={moderator} />
    );

    expect(
      screen.getByText('A moderator did not approve this message. Only ann can see it.')
    ).toBeInTheDocument();
  });
});

describe('BoardHeldNotice, a held message with an attachment', () => {
  const attachment = {
    id: 'a1',
    kind: 'AUDIO' as const,
    url: '/api/board/attachments/a1/file?part=copy',
    posterUrl: null,
    durationSeconds: 61,
  };
  const renderWith = (hasLink: boolean): void => {
    render(
      <BoardHeldNotice
        message={boardMessageFixture({ status: 'HELD', hasLink, attachment })}
        viewer={moderator}
      />
    );
  };

  it.each([
    ['an attachment alone', false, 'Has an attachment.'],
    ['a link beside it', true, 'Has a link and an attachment.'],
  ])('says what held a message with %s', (_what, hasLink, reason) => {
    renderWith(hasLink);

    expect(
      screen.getByText(
        `${reason} Only ann and moderators can see this until a moderator approves it.`
      )
    ).toBeInTheDocument();
  });

  it('plays the attachment for whoever may see the message', () => {
    renderWith(false);

    expect(screen.getByLabelText('Audio from ann')).toHaveAttribute('src', attachment.url);
  });

  it('says before removing that the attachment is deleted', async () => {
    renderWith(false);

    await userEvent.click(screen.getByRole('button', { name: 'Remove' }));

    expect(
      screen.getByRole('alertdialog', { name: 'Remove this message?' })
    ).toHaveAccessibleDescription(
      'Only ann will see it, marked as not approved. Its attachment will be deleted.'
    );
  });
});
