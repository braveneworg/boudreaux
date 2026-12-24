/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { toast } from 'sonner';

import { voteBoardMessageAction } from '@/lib/actions/board-actions';
import { boardReReadsPage } from '@/test-utils/board-re-reads';
import { pendingAction } from '@/test-utils/press-and-confirm';

import { MESSAGE_ID, boardViewerFixture } from './board-fixtures';
import { BoardVoteButtons } from './board-vote-buttons';

/**
 * A vote as it runs: what the buttons do while it is on its way, what is
 * said when it never arrived, and what is read again. What a vote shows and
 * casts is in `board-message.spec.tsx`.
 */

vi.mock('@/lib/actions/board-actions', () => ({ voteBoardMessageAction: vi.fn() }));
vi.mock('sonner', () => ({ toast: { error: vi.fn(), message: vi.fn() } }));

const vote = vi.mocked(voteBoardMessageAction);
const CAST = { success: true as const, data: { upCount: 1, downCount: 0, myVote: 1 as const } };
const NOT_REACHED = 'We could not reach the board. Check your connection and try again.';

/** Show a message's votes to a member, and say what they ask to have read again. */
const renderVotes = (): (() => unknown[]) => {
  const { wrapper, reReads } = boardReReadsPage();
  render(
    <BoardVoteButtons
      message={{ id: MESSAGE_ID, upCount: 0, downCount: 0, myVote: 0 }}
      viewer={boardViewerFixture()}
    />,
    { wrapper }
  );

  return reReads;
};

const thumbsUp = (): HTMLElement => screen.getByRole('button', { name: 'Thumbs up, 0' });

beforeEach(() => {
  vote.mockReset();
  vi.mocked(toast.error).mockReset();
});

describe('BoardVoteButtons, a vote as it runs', () => {
  it('casts one vote for two presses while the first is on its way', async () => {
    const { running, settle } = pendingAction();
    vote.mockReturnValueOnce(running.then(() => CAST));
    renderVotes();

    await userEvent.click(thumbsUp());
    await userEvent.click(thumbsUp());
    settle();

    await waitFor(() => expect(vote.mock.calls).toEqual([[{ messageId: MESSAGE_ID, value: 1 }]]));
  });

  it('keeps both votes pressable, and the focus, while one is on its way', async () => {
    vote.mockReturnValueOnce(pendingAction().running.then(() => CAST));
    renderVotes();

    await userEvent.click(thumbsUp());

    const votes = screen.getAllByRole('button');
    expect([
      votes.map((button) => button.hasAttribute('disabled')),
      votes.map((button) => button.getAttribute('aria-busy')),
      document.activeElement === thumbsUp(),
    ]).toEqual([[false, false], [null, null], true]);
  });

  it('takes another vote once the first has been answered', async () => {
    vote.mockResolvedValueOnce(CAST).mockResolvedValueOnce(CAST);
    renderVotes();

    await userEvent.click(thumbsUp());
    await waitFor(() => expect(vote).toHaveBeenCalledTimes(1));
    await userEvent.click(screen.getByRole('button', { name: 'Thumbs down, 0' }));

    await waitFor(() =>
      expect(vote.mock.calls).toEqual([
        [{ messageId: MESSAGE_ID, value: 1 }],
        [{ messageId: MESSAGE_ID, value: -1 }],
      ])
    );
  });

  it('says the board could not be reached when the vote never arrived', async () => {
    vote.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    renderVotes();

    await userEvent.click(thumbsUp());

    await waitFor(() => expect(vi.mocked(toast.error).mock.calls).toEqual([[NOT_REACHED]]));
  });

  it('reads the board again once the vote is cast', async () => {
    vote.mockResolvedValueOnce(CAST);
    const reReads = renderVotes();

    await userEvent.click(thumbsUp());

    await waitFor(() => expect(reReads()).toEqual([['board']]));
  });
});
