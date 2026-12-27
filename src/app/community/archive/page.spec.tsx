/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { render, screen, within } from '@testing-library/react';

import { boardCaller } from '@/lib/board/board-route';
import { BoardViewerService } from '@/lib/services/board-viewer-service';
import { BOARD_MEMBER_VIEWER } from '@/test-utils/board-record-fixtures';

import BoardArchivePage, { metadata } from './page';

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
vi.mock('@/components/board/board-archive', () => ({
  BoardArchive: () => <div data-testid="archive" />,
}));

const USER = { id: 'c'.repeat(24), username: 'ann', role: 'user' };
const caller = vi.mocked(boardCaller);
const resolve = vi.mocked(BoardViewerService.resolve);

const signIn = (isModerator: boolean): void => {
  caller.mockResolvedValueOnce({ banned: false, user: USER });
  resolve.mockResolvedValueOnce({ ...BOARD_MEMBER_VIEWER, isModerator });
};

beforeEach(() => {
  caller.mockReset();
  resolve.mockReset();
});

describe('the archive’s page', () => {
  it('shows a moderator the archive, with a way back to the board', async () => {
    signIn(true);

    render(await BoardArchivePage());

    expect(screen.getByTestId('archive')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Archive' })).toBeInTheDocument();
    expect(
      within(screen.getByRole('navigation')).getByRole('link', { name: /community/i })
    ).toHaveAttribute('href', '/community');
    expect(metadata.title).toBe('Board archive');
  });

  it('is not found for a member who is not a moderator', async () => {
    signIn(false);

    await expect(BoardArchivePage()).rejects.toThrow('NOT_FOUND');
  });

  it.each([
    ['a guest', { banned: false, user: null } as const],
    ['a suspended account', { banned: true } as const],
  ])('is not found for %s, and nothing is read of them', async (_who, who) => {
    caller.mockResolvedValueOnce(who);

    await expect(BoardArchivePage()).rejects.toThrow('NOT_FOUND');
    expect(resolve).not.toHaveBeenCalled();
  });
});
