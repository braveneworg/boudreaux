/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { toast } from 'sonner';

import { useInfiniteReportedUsersQuery } from '@/hooks/queries/use-infinite-reported-users-query';
import {
  grantBoardModeratorAction,
  kickBoardMemberAction,
  removeBoardModeratorAction,
} from '@/lib/actions/board-moderation-actions';
import { STALE_PAGE_MESSAGE } from '@/lib/utils/stale-server-action';
import { reloadToastCall, staleActionError } from '@/test-utils/stale-action-error';

import { boardModeratorFixture } from './board-fixtures';
import { BoardModeratorControls } from './board-moderator-controls';
import { BoardReportedMembers } from './board-reported-members';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock('@tanstack/react-query', () => ({
  useQueryClient: () => ({ invalidateQueries: vi.fn() }),
}));
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock('@/hooks/queries/use-infinite-reported-users-query', () => ({
  useInfiniteReportedUsersQuery: vi.fn(),
}));
vi.mock('@/hooks/use-infinite-scroll', () => ({ useInfiniteScroll: vi.fn() }));
vi.mock('@/hooks/use-debounce', () => ({ useDebounce: (value: string) => value }));
vi.mock('@/lib/actions/board-moderation-actions', () => ({
  grantBoardModeratorAction: vi.fn(),
  kickBoardMemberAction: vi.fn(),
  removeBoardModeratorAction: vi.fn(),
  restoreBoardMemberAction: vi.fn(),
}));
vi.mock('./use-board-now', () => ({ useBoardNow: () => Date.parse('2026-12-17T15:45:00.000Z') }));

/** Every error toast shown so far. */
const errorToasts = (): unknown[][] => vi.mocked(toast.error).mock.calls;

beforeEach(() => {
  vi.resetAllMocks();
  // One reported member, not yet removed from the board.
  vi.mocked(useInfiniteReportedUsersQuery).mockReturnValue({
    data: {
      pages: [
        {
          rows: [
            {
              userId: 'a'.repeat(24),
              username: 'rowdy',
              email: 'rowdy@example.com',
              reportCount: 3,
              latestReportedAt: '2026-12-17T15:02:00.000Z',
              removedFromBoard: false,
            },
          ],
          nextSkip: null,
        },
      ],
    },
    isPending: false,
    isError: false,
    hasNextPage: false,
    isFetchingNextPage: false,
    fetchNextPage: vi.fn(),
    refetch: vi.fn(),
  } as never);
});

describe('the board’s screens on a page older than the deploy', () => {
  it('tells an admin removing a reported member to reload, in the reload toast alone', async () => {
    vi.mocked(kickBoardMemberAction).mockRejectedValueOnce(staleActionError());
    render(<BoardReportedMembers />);

    await userEvent.click(screen.getByRole('button', { name: 'Remove rowdy from the board' }));

    await waitFor(() => expect(errorToasts()).toEqual([reloadToastCall()]));
    expect(screen.getByRole('button', { name: 'Remove rowdy from the board' })).toBeEnabled();
  });

  it('tells an admin naming a moderator to reload, under the field', async () => {
    vi.mocked(grantBoardModeratorAction).mockRejectedValueOnce(staleActionError());
    render(<BoardModeratorControls members={[]} />);

    await userEvent.type(screen.getByLabelText('Username'), 'tapehiss');
    await userEvent.click(screen.getByRole('button', { name: 'Make moderator' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(STALE_PAGE_MESSAGE);
    await waitFor(() => expect(errorToasts()).toEqual([reloadToastCall()]));
  });

  it('tells an admin changing a list to reload, in the reload toast alone', async () => {
    vi.mocked(removeBoardModeratorAction).mockRejectedValueOnce(staleActionError());
    render(<BoardModeratorControls members={[boardModeratorFixture('tapehiss')]} />);

    await userEvent.click(screen.getByRole('button', { name: 'Remove tapehiss as a moderator' }));

    await waitFor(() => expect(errorToasts()).toEqual([reloadToastCall()]));
  });
});
