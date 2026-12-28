/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { render, screen, within } from '@testing-library/react';

import { boardCaller } from '@/lib/board/board-route';
import { BoardMemberService } from '@/lib/services/board-member-service';
import { BoardViewerService } from '@/lib/services/board-viewer-service';
import type { BoardMemberRow } from '@/lib/types/domain/board';
import { BOARD_MEMBER_VIEWER } from '@/test-utils/board-record-fixtures';

import BoardRemovedMembersPage, { metadata } from './page';

vi.mock('server-only', () => ({}));
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('NOT_FOUND');
  },
}));
vi.mock('@/lib/board/board-route', () => ({ boardCaller: vi.fn() }));
vi.mock('@/lib/services/board-viewer-service', () => ({
  BoardViewerService: { resolve: vi.fn() },
}));
vi.mock('@/lib/services/board-member-service', () => ({
  BoardMemberService: { listRemoved: vi.fn() },
}));
vi.mock('@/components/board/board-removed-members', () => ({
  BoardRemovedMembers: ({ removed }: { removed: BoardMemberRow[] }) => (
    <div data-testid="removed">{removed.map(({ username }) => username).join(',')}</div>
  ),
}));

const USER = { id: 'c'.repeat(24), username: 'ann', role: 'user' };
const ROWDY: BoardMemberRow = {
  userId: 'd'.repeat(24),
  username: 'rowdy',
  role: 'MEMBER',
  removedAt: '2026-12-10T00:00:00.000Z',
};
const caller = vi.mocked(boardCaller);
const resolve = vi.mocked(BoardViewerService.resolve);
const removed = vi.mocked(BoardMemberService.listRemoved);

const signIn = (isModerator: boolean): void => {
  caller.mockResolvedValueOnce({ banned: false, user: USER });
  resolve.mockResolvedValueOnce({ ...BOARD_MEMBER_VIEWER, isModerator });
};

beforeEach(() => {
  caller.mockReset();
  resolve.mockReset();
  removed.mockReset();
});

describe('the removed members’ page', () => {
  it('shows a moderator who was removed, with a way back to the board', async () => {
    signIn(true);
    removed.mockResolvedValueOnce([ROWDY]);

    render(await BoardRemovedMembersPage());

    expect(screen.getByTestId('removed')).toHaveTextContent('rowdy');
    expect(screen.getByRole('heading', { level: 1, name: 'Removed members' })).toBeInTheDocument();
    expect(
      within(screen.getByRole('navigation')).getByRole('link', { name: /community/i })
    ).toHaveAttribute('href', '/community');
    expect(metadata.title).toBe('Removed members');
  });

  it('is not found for a member who is not a moderator, and nobody is listed for them', async () => {
    signIn(false);

    await expect(BoardRemovedMembersPage()).rejects.toThrow('NOT_FOUND');
    expect(removed).not.toHaveBeenCalled();
  });

  it.each([
    ['a guest', { banned: false, user: null } as const],
    ['a suspended account', { banned: true } as const],
  ])('is not found for %s, and nothing is read of them', async (_who, who) => {
    caller.mockResolvedValueOnce(who);

    await expect(BoardRemovedMembersPage()).rejects.toThrow('NOT_FOUND');
    expect(resolve).not.toHaveBeenCalled();
  });
});
