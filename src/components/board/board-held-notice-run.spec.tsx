/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { render, screen, waitFor } from '@testing-library/react';
import { toast } from 'sonner';

import { decideBoardMessageAction } from '@/lib/actions/board-moderation-actions';
import { boardReReadsPage } from '@/test-utils/board-re-reads';
import { boardQuestion, pendingAction, pressAndConfirm } from '@/test-utils/press-and-confirm';

import { boardMessageFixture, boardViewerFixture } from './board-fixtures';
import { BoardHeldNotice } from './board-held-notice';

/**
 * A moderator's decision on a held message as it runs: what the notice
 * shows while it is on its way, what is said when it never arrived, and
 * what is read again. What the notice says and asks is in
 * `board-held-notice.spec.tsx`.
 */

vi.mock('@/lib/actions/board-archive-actions', () => ({}));
vi.mock('@/lib/actions/board-moderation-actions', () => ({ decideBoardMessageAction: vi.fn() }));
vi.mock('sonner', () => ({ toast: { error: vi.fn() } }));

const decide = vi.mocked(decideBoardMessageAction);
const DECIDED = { success: true as const, data: boardMessageFixture() };
const REFUSED = {
  success: false as const,
  error: 'That message is gone.',
  code: 'NOT_FOUND' as const,
};
const NOT_REACHED = 'We could not reach the board. Check your connection and try again.';

/** Show a held message to a moderator, and say what the notice asks to have read again. */
const renderHeld = (): (() => unknown[]) => {
  const { wrapper, reReads } = boardReReadsPage();
  render(
    <BoardHeldNotice
      message={boardMessageFixture({ status: 'HELD', hasLink: true })}
      viewer={boardViewerFixture({ isModerator: true })}
    />,
    { wrapper }
  );

  return reReads;
};

/** The notice's own Approve and Remove: found once the question that hid them has gone. */
const bothButtons = (): HTMLElement[] => [
  screen.getByRole('button', { name: 'Approve' }),
  screen.getByRole('button', { name: 'Remove' }),
];

beforeEach(() => {
  decide.mockReset();
  vi.mocked(toast.error).mockReset();
});

describe('BoardHeldNotice, a decision as it runs', () => {
  it('says the board could not be reached when the decision never arrived', async () => {
    decide.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    renderHeld();

    await pressAndConfirm('Approve', 'Approve');

    await waitFor(() => expect(vi.mocked(toast.error).mock.calls).toEqual([[NOT_REACHED]]));
  });

  it('takes no other decision while one is on its way', async () => {
    const { running, settle } = pendingAction();
    decide.mockReturnValueOnce(running.then(() => REFUSED));
    renderHeld();
    await pressAndConfirm('Approve', 'Approve');

    // Asked for hidden: the question is still up, and hides the notice from a role query.
    const decisions = screen
      .getAllByRole('button', { hidden: true })
      .filter(({ textContent }) => textContent === 'Approve' || textContent === 'Remove')
      .filter((button) => !boardQuestion().contains(button));
    const disabledOnItsWay = decisions.map((button) => button.hasAttribute('disabled'));
    settle();
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());

    expect([
      disabledOnItsWay,
      bothButtons().map((button) => button.hasAttribute('disabled')),
    ]).toEqual([
      [true, true],
      [false, false],
    ]);
  });

  it('reads the board again once the decision is made', async () => {
    decide.mockResolvedValueOnce(DECIDED);
    const reReads = renderHeld();

    await pressAndConfirm('Approve', 'Approve');

    await waitFor(() => expect(reReads()).toEqual([['board']]));
  });

  it('reads nothing again for a decision that was refused', async () => {
    decide.mockResolvedValueOnce(REFUSED);
    const reReads = renderHeld();

    await pressAndConfirm('Approve', 'Approve');

    // The question goes once the decision has ended, and a re-read would have been asked for by then.
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    expect(reReads()).toEqual([]);
  });
});
