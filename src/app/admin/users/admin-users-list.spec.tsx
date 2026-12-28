/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { toast } from 'sonner';

import { useInfiniteAdminUsersQuery } from '@/hooks/queries/use-infinite-admin-users-query';
import { useInfiniteScroll } from '@/hooks/use-infinite-scroll';
import { makeUserAdminAction } from '@/lib/actions/make-user-admin-action';
import { ADMIN_USERS_SEARCH_MAX, type AdminUserDto } from '@/lib/validation/admin-user-schema';
import { boardQuestion, pressAndConfirm } from '@/test-utils/press-and-confirm';
import { reloadToastCall, staleActionError } from '@/test-utils/stale-action-error';

import { AdminUsersList } from './admin-users-list';

const invalidateQueries = vi.hoisted(() => vi.fn());

vi.mock('@tanstack/react-query', () => ({ useQueryClient: () => ({ invalidateQueries }) }));
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock('@/hooks/queries/use-infinite-admin-users-query', () => ({
  useInfiniteAdminUsersQuery: vi.fn(),
}));
vi.mock('@/hooks/use-infinite-scroll', () => ({ useInfiniteScroll: vi.fn() }));
vi.mock('@/hooks/use-debounce', () => ({ useDebounce: (value: string) => value }));
vi.mock('@/lib/actions/make-user-admin-action', () => ({ makeUserAdminAction: vi.fn() }));

const USER_ID = 'a'.repeat(24);
const MAKE_FAN_ADMIN = 'Make fan an admin';

const fetchNextPage = vi.fn();
const refetch = vi.fn();

const listed = (overrides: Partial<AdminUserDto> = {}): AdminUserDto => ({
  userId: USER_ID,
  username: 'fan',
  email: 'fan@example.com',
  isAdmin: false,
  isBanned: false,
  joinedAt: '2026-01-15T12:00:00.000Z',
  ...overrides,
});

/** What the query hook answers; `rows` become its one loaded page. */
const answer = (rows: AdminUserDto[], overrides: Record<string, unknown> = {}): void => {
  vi.mocked(useInfiniteAdminUsersQuery).mockReturnValue({
    data: { pages: [{ rows, nextSkip: null }] },
    isPending: false,
    isError: false,
    hasNextPage: false,
    isFetchingNextPage: false,
    fetchNextPage,
    refetch,
    ...overrides,
  } as never);
};

const row = (email = 'fan@example.com'): HTMLElement =>
  within(screen.getByRole('list', { name: 'Users' }))
    .getByText(email)
    .closest('li') as HTMLElement;

const searchBox = (): HTMLElement => screen.getByRole('searchbox', { name: 'Search users' });

/** The question has gone, so the page behind it can be read. */
const questionCloses = async (): Promise<void> => {
  await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
};

beforeEach(() => {
  vi.resetAllMocks();
  answer([listed()]);
});

describe('AdminUsersList', () => {
  it('says once it answers a click, so an end-to-end test can wait before it clicks', () => {
    const { container } = render(<AdminUsersList />);

    expect(container.firstElementChild).toHaveAttribute('data-hydrated', 'true');
  });

  it('says it is loading until the first page arrives', () => {
    answer([], { data: undefined, isPending: true });
    render(<AdminUsersList />);

    expect(screen.getByRole('status')).toHaveTextContent('Loading the users');
  });

  it('says the list could not be loaded, and tries again on request', async () => {
    answer([], { data: undefined, isError: true });
    render(<AdminUsersList />);

    await userEvent.click(
      within(screen.getByRole('alert')).getByRole('button', { name: 'Try again' })
    );

    expect([screen.getByRole('alert').textContent, refetch.mock.calls.length]).toEqual([
      'The users could not be loaded.Try again',
      1,
    ]);
  });

  it('says there are no users when an unsearched list is empty', () => {
    answer([]);
    render(<AdminUsersList />);

    expect(screen.getByText('There are no users.')).toBeInTheDocument();
  });

  it('says nobody matches when a search finds no one', async () => {
    answer([]);
    render(<AdminUsersList />);

    await userEvent.type(searchBox(), 'zz');

    expect(screen.getByText('No user matches that search.')).toBeInTheDocument();
  });

  it('asks for the users that match what is typed', async () => {
    render(<AdminUsersList />);

    await userEvent.type(searchBox(), 'fa');

    expect(vi.mocked(useInfiniteAdminUsersQuery).mock.calls.at(-1)).toEqual(['fa']);
  });

  // The route refuses a longer search, and "Try again" could never succeed.
  it('holds no longer a search than the list accepts', async () => {
    render(<AdminUsersList />);

    await userEvent.click(searchBox());
    await userEvent.paste('a'.repeat(ADMIN_USERS_SEARCH_MAX + 1));

    expect(searchBox()).toHaveValue('a'.repeat(ADMIN_USERS_SEARCH_MAX));
  });

  it('lists a user with their email and the day they joined', () => {
    render(<AdminUsersList />);

    expect(row()).toHaveTextContent(/fan.*fan@example\.com.*Joined Jan 15, 2026/);
  });

  it('lists a user once when a later page repeats them, as a signup between two reads does', () => {
    const second = listed({
      userId: 'b'.repeat(24),
      username: 'other',
      email: 'other@example.com',
    });
    answer([], {
      data: {
        pages: [
          { rows: [listed(), second], nextSkip: 2 },
          { rows: [second], nextSkip: null },
        ],
      },
    });

    render(<AdminUsersList />);

    expect(
      within(screen.getByRole('list', { name: 'Users' })).getAllByRole('listitem')
    ).toHaveLength(2);
  });

  it('says so of a user who has no username, in the row and on its button', () => {
    answer([listed({ username: null })]);
    render(<AdminUsersList />);

    expect(row()).toHaveTextContent('No username');
    expect(
      within(row()).getByRole('button', { name: 'Make fan@example.com an admin' })
    ).toBeInTheDocument();
  });

  it.each([
    ['an admin', { isAdmin: true }, 'Admin'],
    ['a banned user', { isBanned: true }, 'Banned'],
  ])('marks %s, and offers no way to make them an admin', (_, fields, mark) => {
    answer([listed(fields)]);
    render(<AdminUsersList />);

    expect(within(row()).getByText(mark)).toBeInTheDocument();
    expect(within(row()).queryByRole('button')).not.toBeInTheDocument();
  });

  it('asks before it makes a user an admin, naming them, and does nothing on Cancel', async () => {
    render(<AdminUsersList />);

    await userEvent.click(screen.getByRole('button', { name: MAKE_FAN_ADMIN }));
    expect(boardQuestion()).toHaveTextContent('Make fan an admin?');
    await userEvent.click(within(boardQuestion()).getByRole('button', { name: 'Cancel' }));
    await questionCloses();

    expect(vi.mocked(makeUserAdminAction).mock.calls).toEqual([]);
  });

  it('makes the user an admin on a yes, says so, and reads the list again', async () => {
    vi.mocked(makeUserAdminAction).mockResolvedValueOnce({ success: true });
    render(<AdminUsersList />);

    await pressAndConfirm(MAKE_FAN_ADMIN, 'Make admin');
    await questionCloses();

    expect(vi.mocked(makeUserAdminAction).mock.calls).toEqual([[{ userId: USER_ID }]]);
    expect(vi.mocked(toast.success).mock.calls).toEqual([['fan is now an admin.']]);
    expect(invalidateQueries.mock.calls).toEqual([[{ queryKey: ['adminUsers'] }]]);
  });

  it('says why when the action refuses, and reads the list again', async () => {
    vi.mocked(makeUserAdminAction).mockResolvedValueOnce({
      success: false,
      error: 'That user no longer exists.',
    });
    render(<AdminUsersList />);

    await pressAndConfirm(MAKE_FAN_ADMIN, 'Make admin');
    await questionCloses();

    expect(vi.mocked(toast.error).mock.calls).toEqual([['That user no longer exists.']]);
    expect(vi.mocked(toast.success).mock.calls).toEqual([]);
    expect(invalidateQueries.mock.calls).toEqual([[{ queryKey: ['adminUsers'] }]]);
  });

  it('says the request did not go through when the call fails, and can be asked again', async () => {
    vi.mocked(makeUserAdminAction).mockRejectedValueOnce(new Error('Failed to fetch'));
    render(<AdminUsersList />);

    await pressAndConfirm(MAKE_FAN_ADMIN, 'Make admin');
    await questionCloses();

    expect(vi.mocked(toast.error).mock.calls).toEqual([
      ['We could not reach the server. Check your connection and try again.'],
    ]);
    expect(screen.getByRole('button', { name: MAKE_FAN_ADMIN })).toBeEnabled();
  });

  it('offers a reload, once, when the page is older than the running build', async () => {
    vi.mocked(makeUserAdminAction).mockRejectedValueOnce(staleActionError());
    render(<AdminUsersList />);

    await pressAndConfirm(MAKE_FAN_ADMIN, 'Make admin');
    await questionCloses();

    expect(vi.mocked(toast.error).mock.calls).toEqual([reloadToastCall()]);
  });

  it('loads the next page when the end of the list comes into view', () => {
    answer([listed()], { hasNextPage: true });
    render(<AdminUsersList />);

    expect(vi.mocked(useInfiniteScroll).mock.calls.at(-1)?.[1]).toEqual({
      hasNextPage: true,
      isFetchingNextPage: false,
      fetchNextPage,
    });
  });

  it('says it is loading more while the next page is on its way', () => {
    answer([listed()], { hasNextPage: true, isFetchingNextPage: true });
    render(<AdminUsersList />);

    expect(screen.getByRole('status')).toHaveTextContent('Loading more users');
  });
});
