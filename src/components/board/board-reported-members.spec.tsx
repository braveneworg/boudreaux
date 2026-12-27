/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { toast } from 'sonner';

import { useInfiniteReportedUsersQuery } from '@/hooks/queries/use-infinite-reported-users-query';
import { useInfiniteScroll } from '@/hooks/use-infinite-scroll';
import { restoreBoardMemberAction } from '@/lib/actions/board-moderation-actions';
import {
  REPORTED_USERS_SEARCH_MAX,
  type ReportedUserDto,
} from '@/lib/validation/abuse-report-schema';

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
vi.mock('@/lib/actions/board-moderation-actions', () => ({
  restoreBoardMemberAction: vi.fn(),
}));
vi.mock('./use-board-now', () => ({ useBoardNow: () => Date.parse('2026-12-17T15:45:00.000Z') }));

const USER_ID = 'a'.repeat(24);

const fetchNextPage = vi.fn();
const refetch = vi.fn();

/** What the query hook answers; `rows` become its one loaded page. */
const answer = (rows: ReportedUserDto[], overrides: Record<string, unknown> = {}): void => {
  vi.mocked(useInfiniteReportedUsersQuery).mockReturnValue({
    ...reportedMembersLoadedFixture(rows),
    fetchNextPage,
    refetch,
    ...overrides,
  } as never);
};

const row = (name = 'rowdy'): HTMLElement =>
  within(screen.getByRole('list', { name: 'Reported members' }))
    .getByText(name)
    .closest('li') as HTMLElement;

beforeEach(() => {
  vi.resetAllMocks();
  answer([reported()]);
});

describe('BoardReportedMembers', () => {
  it('says once it answers a click, so an end-to-end test can wait before it clicks', () => {
    const { container } = render(<BoardReportedMembers />);

    expect(container.firstElementChild).toHaveAttribute('data-hydrated', 'true');
  });

  it('says it is loading until the first page arrives', () => {
    answer([], { data: undefined, isPending: true });
    render(<BoardReportedMembers />);

    expect(screen.getByRole('status')).toHaveTextContent('Loading the reported members');
  });

  it('says the list could not be loaded, and tries again on request', async () => {
    answer([], { data: undefined, isError: true });
    render(<BoardReportedMembers />);

    await userEvent.click(
      within(screen.getByRole('alert')).getByRole('button', { name: 'Try again' })
    );

    expect([screen.getByRole('alert').textContent, refetch.mock.calls.length]).toEqual([
      'The reported members could not be loaded.Try again',
      1,
    ]);
  });

  it('says nobody has been reported when the list is empty', () => {
    answer([]);
    render(<BoardReportedMembers />);

    expect(screen.getByText('Nobody has been reported.')).toBeInTheDocument();
  });

  it('says nobody matches when a search finds no one', async () => {
    answer([]);
    render(<BoardReportedMembers />);

    await userEvent.type(screen.getByRole('searchbox', { name: 'Search reported members' }), 'zz');

    expect(screen.getByText('No reported member matches that search.')).toBeInTheDocument();
  });

  it('asks for the members that match what is typed', async () => {
    render(<BoardReportedMembers />);

    await userEvent.type(screen.getByRole('searchbox', { name: 'Search reported members' }), 'row');

    expect(vi.mocked(useInfiniteReportedUsersQuery).mock.calls.at(-1)).toEqual(['row']);
  });

  // The route refuses a longer search, and "Try again" could never succeed.
  it('holds no longer a search than the list accepts', async () => {
    render(<BoardReportedMembers />);
    const box = screen.getByRole('searchbox', { name: 'Search reported members' });

    await userEvent.click(box);
    await userEvent.paste('a'.repeat(REPORTED_USERS_SEARCH_MAX + 1));

    expect(box).toHaveValue('a'.repeat(REPORTED_USERS_SEARCH_MAX));
  });

  it('lists a member with their email, how often they were reported, and when last', () => {
    render(<BoardReportedMembers />);

    expect(row()).toHaveTextContent(/rowdy.*rowdy@example\.com.*3 reports.*Today at/);
  });

  it('counts a single report in the singular', () => {
    answer([reported({ reportCount: 1 })]);
    render(<BoardReportedMembers />);

    expect(row()).toHaveTextContent(/1 report(?!s)/);
  });

  it('marks a removed member, and lets them back on request', async () => {
    answer([reported({ removedFromBoard: true })]);
    vi.mocked(restoreBoardMemberAction).mockResolvedValueOnce({
      success: true,
      data: { userId: USER_ID },
    });
    render(<BoardReportedMembers />);

    await userEvent.click(
      within(row()).getByRole('button', { name: 'Let rowdy back on the board' })
    );

    await waitFor(() =>
      expect([
        row().textContent?.includes('Removed from the board'),
        vi.mocked(restoreBoardMemberAction).mock.calls,
        vi.mocked(toast.success).mock.calls,
      ]).toEqual([true, [[{ userId: USER_ID }]], [['rowdy is back on the board.']]])
    );
  });

  it('holds every button while a member is let back', async () => {
    answer([
      reported({ removedFromBoard: true }),
      reported({ userId: 'b'.repeat(24), username: 'tapehiss' }),
    ]);
    vi.mocked(restoreBoardMemberAction).mockReturnValueOnce(new Promise(() => undefined));
    render(<BoardReportedMembers />);

    await userEvent.click(screen.getByRole('button', { name: 'Let rowdy back on the board' }));

    expect(screen.getByRole('button', { name: 'Remove tapehiss from the board' })).toBeDisabled();
  });

  it('loads the next page when the end of the list comes into view', () => {
    answer([reported()], { hasNextPage: true });
    render(<BoardReportedMembers />);

    expect(vi.mocked(useInfiniteScroll).mock.calls.at(-1)?.[1]).toEqual({
      hasNextPage: true,
      isFetchingNextPage: false,
      fetchNextPage,
    });
  });

  it('says it is loading more while the next page is on its way', () => {
    answer([reported()], { hasNextPage: true, isFetchingNextPage: true });
    render(<BoardReportedMembers />);

    expect(screen.getByRole('status')).toHaveTextContent('Loading more reported members');
  });
});
