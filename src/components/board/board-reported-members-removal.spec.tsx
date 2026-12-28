/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { toast } from 'sonner';

import { useInfiniteReportedUsersQuery } from '@/hooks/queries/use-infinite-reported-users-query';
import { kickBoardMemberAction } from '@/lib/actions/board-moderation-actions';
import type { ReportedUserDto } from '@/lib/validation/abuse-report-schema';
import { boardQuestion, pendingAction, pressAndConfirm } from '@/test-utils/press-and-confirm';

import { reportedMemberFixture as reported, reportedMembersLoadedFixture } from './board-fixtures';
import { BoardReportedMembers } from './board-reported-members';

const invalidateQueries = vi.hoisted(() => vi.fn());

vi.mock('@tanstack/react-query', () => ({ useQueryClient: () => ({ invalidateQueries }) }));
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock('@/hooks/queries/use-infinite-reported-users-query', () => ({
  useInfiniteReportedUsersQuery: vi.fn(),
}));
vi.mock('@/hooks/use-infinite-scroll', () => ({ useInfiniteScroll: vi.fn() }));
vi.mock('@/hooks/use-debounce', () => ({ useDebounce: (value: string) => value }));
vi.mock('@/lib/actions/board-archive-actions', () => ({}));
vi.mock('@/lib/actions/board-moderation-actions', () => ({ kickBoardMemberAction: vi.fn() }));
vi.mock('./use-board-now', () => ({ useBoardNow: () => Date.parse('2026-12-17T15:45:00.000Z') }));

const USER_ID = 'a'.repeat(24);
const NOT_SENT = 'That did not go through. Check your connection and try again.';
const REMOVE_ROWDY = 'Remove rowdy from the board';
const YES = 'Remove from the board';

/** What the query hook answers; `rows` become its one loaded page. */
const answer = (rows: ReportedUserDto[]): void => {
  vi.mocked(useInfiniteReportedUsersQuery).mockReturnValue({
    ...reportedMembersLoadedFixture(rows),
    fetchNextPage: vi.fn(),
    refetch: vi.fn(),
  } as never);
};

beforeEach(() => {
  vi.resetAllMocks();
  answer([reported()]);
});

describe('BoardReportedMembers, an admin removing a reported member', () => {
  it('asks first, saying what removal does and who can undo it', async () => {
    render(<BoardReportedMembers />);

    await userEvent.click(screen.getByRole('button', { name: REMOVE_ROWDY }));

    expect(
      screen.getByRole('alertdialog', { name: 'Remove rowdy from the board?' })
    ).toHaveAccessibleDescription(
      'They will not be able to post, and every message they wrote will be hidden. A moderator can let them back.'
    );
  });

  it('removes nobody for the question being asked', async () => {
    render(<BoardReportedMembers />);

    await userEvent.click(screen.getByRole('button', { name: REMOVE_ROWDY }));

    expect(kickBoardMemberAction).not.toHaveBeenCalled();
  });

  it('removes nobody when the admin cancels', async () => {
    render(<BoardReportedMembers />);
    await userEvent.click(screen.getByRole('button', { name: REMOVE_ROWDY }));

    await userEvent.click(within(boardQuestion()).getByRole('button', { name: 'Cancel' }));

    expect(kickBoardMemberAction).not.toHaveBeenCalled();
  });

  it('asks about a member with no username as "this member"', async () => {
    answer([reported({ username: null })]);
    render(<BoardReportedMembers />);

    await userEvent.click(
      screen.getByRole('button', { name: 'Remove this member from the board' })
    );

    expect(
      screen.getByRole('alertdialog', { name: 'Remove this member from the board?' })
    ).toBeInTheDocument();
  });

  it('removes the member once the admin says yes, says so, and reads the list again', async () => {
    vi.mocked(kickBoardMemberAction).mockResolvedValueOnce({
      success: true,
      data: { userId: USER_ID },
    });
    render(<BoardReportedMembers />);

    await pressAndConfirm(REMOVE_ROWDY, YES);

    await waitFor(() =>
      expect([
        vi.mocked(kickBoardMemberAction).mock.calls,
        vi.mocked(toast.success).mock.calls,
        invalidateQueries.mock.calls,
      ]).toEqual([
        [[{ userId: USER_ID }]],
        [['rowdy is removed from the board.']],
        [[{ queryKey: ['abuseReports'] }]],
      ])
    );
  });

  it('says the member is removed while the list is read again, and holds the button until it is', async () => {
    const { running, settle } = pendingAction();
    invalidateQueries.mockReturnValueOnce(running);
    vi.mocked(kickBoardMemberAction).mockResolvedValueOnce({
      success: true,
      data: { userId: USER_ID },
    });
    render(<BoardReportedMembers />);

    await pressAndConfirm(REMOVE_ROWDY, YES);
    await waitFor(() => expect(invalidateQueries).toHaveBeenCalledTimes(1));
    const whileReading = [
      vi.mocked(toast.success).mock.calls.length,
      // Asked for hidden: the question waits on the list too, and hides the page behind it.
      screen.getByRole('button', { name: REMOVE_ROWDY, hidden: true }).hasAttribute('disabled'),
    ];
    settle();

    await waitFor(() => expect(screen.getByRole('button', { name: REMOVE_ROWDY })).toBeEnabled());
    expect(whileReading).toEqual([1, true]);
  });

  it('shows why a removal was refused, and leaves the list as it was', async () => {
    vi.mocked(kickBoardMemberAction).mockResolvedValueOnce({
      success: false,
      error: 'Only a moderator can do that.',
      code: 'FORBIDDEN',
    });
    render(<BoardReportedMembers />);

    await pressAndConfirm(REMOVE_ROWDY, YES);

    await waitFor(() =>
      expect([vi.mocked(toast.error).mock.calls, invalidateQueries.mock.calls]).toEqual([
        [['Only a moderator can do that.']],
        [],
      ])
    );
  });

  it('says a removal that never arrived did not go through, and frees the button', async () => {
    vi.mocked(kickBoardMemberAction).mockRejectedValueOnce(new Error('offline'));
    render(<BoardReportedMembers />);

    await pressAndConfirm(REMOVE_ROWDY, YES);

    await waitFor(() => expect(vi.mocked(toast.error).mock.calls).toEqual([[NOT_SENT]]));
    expect(screen.getByRole('button', { name: REMOVE_ROWDY })).toBeEnabled();
  });
});
