/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { render, screen, waitFor } from '@testing-library/react';
import { toast } from 'sonner';

import { kickBoardMemberAction } from '@/lib/actions/board-moderation-actions';
import { boardReReadsPage } from '@/test-utils/board-re-reads';
import { pressAndConfirm } from '@/test-utils/press-and-confirm';

import { ANN } from './board-fixtures';
import { BoardKickButton } from './board-kick-button';

/**
 * A removal from a message as it runs: what is said when it never arrived,
 * what is read again, and when the moderator is told it is done. What the
 * button asks and says is in `board-message.spec.tsx`.
 */

vi.mock('@/lib/actions/board-archive-actions', () => ({}));
vi.mock('@/lib/actions/board-moderation-actions', () => ({ kickBoardMemberAction: vi.fn() }));
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

const kick = vi.mocked(kickBoardMemberAction);
const REMOVED = { success: true as const, data: { userId: ANN.id } };
const NOT_REACHED = 'We could not reach the board. Check your connection and try again.';

/** Show the button on one of ann's messages, press it and say yes. */
const removeAnn = async () => {
  const page = boardReReadsPage();
  render(<BoardKickButton author={ANN} />, { wrapper: page.wrapper });
  const answerReRead = page.holdNextReRead();
  await pressAndConfirm('Kick ann from the board', 'Remove from the board');

  return { reReads: page.reReads, answerReRead };
};

const said = (): unknown[][][] => [
  vi.mocked(toast.error).mock.calls,
  vi.mocked(toast.success).mock.calls,
];

beforeEach(() => {
  kick.mockReset();
  vi.mocked(toast.error).mockReset();
  vi.mocked(toast.success).mockReset();
});

describe('BoardKickButton, a removal as it runs', () => {
  it('says the board could not be reached when the removal never arrived', async () => {
    kick.mockRejectedValueOnce(new TypeError('Failed to fetch'));

    await removeAnn();

    // The question goes once the removal has ended, and with it anything it had to say.
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    expect(said()).toEqual([[[NOT_REACHED]], []]);
  });

  it('reads the board again once the member is removed', async () => {
    kick.mockResolvedValueOnce(REMOVED);

    const { reReads } = await removeAnn();

    await waitFor(() => expect(reReads()).toEqual([['board']]));
  });

  it('says the member was removed only once the board has been read again', async () => {
    kick.mockResolvedValueOnce(REMOVED);
    const { reReads, answerReRead } = await removeAnn();
    await waitFor(() => expect(reReads()).toEqual([['board']]));

    const saidWhileReading = said().map((calls) => [...calls]);
    answerReRead();

    await waitFor(() => expect(said()).toEqual([[], [['ann was removed from the board.']]]));
    expect(saidWhileReading).toEqual([[], []]);
  });
});
