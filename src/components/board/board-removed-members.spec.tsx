/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { toast } from 'sonner';

import { restoreBoardMemberAction } from '@/lib/actions/board-moderation-actions';
import type { BoardMemberRow } from '@/lib/types/domain/board';
import { createQueryWrapper } from '@/test-utils/create-query-wrapper';

import { boardRemovedMemberFixture } from './board-fixtures';
import { BoardRemovedMembers } from './board-removed-members';

const refresh = vi.hoisted(() => vi.fn());

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }));
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock('@/lib/actions/board-archive-actions', () => ({}));
vi.mock('@/lib/actions/board-moderation-actions', () => ({ restoreBoardMemberAction: vi.fn() }));
vi.mock('./use-board-now', () => ({ useBoardNow: () => Date.parse('2026-12-17T15:45:00.000Z') }));

const restore = vi.mocked(restoreBoardMemberAction);
const removed = boardRemovedMemberFixture;

const renderList = (members: BoardMemberRow[] = []) =>
  render(<BoardRemovedMembers removed={members} />, { wrapper: createQueryWrapper() });

beforeEach(() => {
  refresh.mockReset();
  restore.mockReset();
  vi.mocked(toast.error).mockReset();
  vi.mocked(toast.success).mockReset();
});

describe('BoardRemovedMembers', () => {
  it('says once it answers a click, so an end-to-end test can wait before it clicks', () => {
    const { container } = renderList();

    expect(container.firstElementChild).toHaveAttribute('data-hydrated', 'true');
  });

  it('says so when nobody is removed', () => {
    renderList();

    expect(screen.getByText('Nobody is removed from the board.')).toBeInTheDocument();
  });

  it('lets a member back by their id, says so and reads the list again', async () => {
    restore.mockResolvedValueOnce({ success: true, data: { userId: 'id-rowdy' } });
    renderList([removed('rowdy')]);

    await userEvent.click(screen.getByRole('button', { name: 'Let rowdy back on the board' }));

    expect(restore.mock.calls).toEqual([[{ userId: 'id-rowdy' }]]);
    await waitFor(() =>
      expect(vi.mocked(toast.success).mock.calls).toEqual([['rowdy is back on the board.']])
    );
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('lets back a member who has no username', async () => {
    restore.mockResolvedValueOnce({ success: true, data: { userId: 'id-9' } });
    renderList([removed(null, 'id-9')]);

    await userEvent.click(
      screen.getByRole('button', { name: 'Let this member back on the board' })
    );

    await waitFor(() =>
      expect(vi.mocked(toast.success).mock.calls).toEqual([['This member is back on the board.']])
    );
  });

  it('says why it could not, and reads nothing again', async () => {
    restore.mockResolvedValueOnce({
      success: false,
      code: 'INVALID_INPUT',
      error: 'That member is not removed from the board.',
    });
    renderList([removed('rowdy')]);

    await userEvent.click(screen.getByRole('button', { name: 'Let rowdy back on the board' }));

    await waitFor(() =>
      expect(vi.mocked(toast.error).mock.calls).toEqual([
        ['That member is not removed from the board.'],
      ])
    );
    expect(refresh).not.toHaveBeenCalled();
  });
});
