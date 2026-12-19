/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import type { BoardMemberRow } from '@/lib/types/domain/board';
import { pressAndConfirm } from '@/test-utils/press-and-confirm';

import { boardModeratorFixture, boardRemovedMemberFixture } from './board-fixtures';
import { BoardModeratorList, BoardRemovedList } from './board-moderator-lists';

vi.mock('./use-board-now', () => ({ useBoardNow: () => Date.parse('2026-12-17T15:45:00.000Z') }));

const moderator = boardModeratorFixture;
const removed = boardRemovedMemberFixture;

const onRemove = vi.fn();
const onRestore = vi.fn();

beforeEach(() => {
  onRemove.mockReset();
  onRestore.mockReset();
});

describe('BoardModeratorList', () => {
  const renderList = (moderators: BoardMemberRow[], isWorking = false) =>
    render(
      <BoardModeratorList moderators={moderators} isWorking={isWorking} onRemove={onRemove} />
    );

  it('lists the moderators, each with the way to take the role back', () => {
    renderList([moderator('tapehiss'), moderator('dustjacket')]);

    const list = screen.getByRole('list', { name: 'Moderators' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(2);
    expect(
      within(list).getByRole('button', { name: 'Remove tapehiss as a moderator' })
    ).toBeEnabled();
  });

  it('says who moderates when there are none', () => {
    renderList([]);

    expect(screen.getByText('No moderators yet. Admins moderate the board.')).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Moderators' })).not.toBeInTheDocument();
  });

  it('names a moderator who has no username, and offers no button it could not carry out', () => {
    renderList([moderator(null, 'id-1')]);

    const list = screen.getByRole('list', { name: 'Moderators' });
    expect(within(list).getByText('No username')).toBeInTheDocument();
    expect(within(list).queryByRole('button')).not.toBeInTheDocument();
  });

  it('asks before taking the role back, saying what the moderator loses', async () => {
    renderList([moderator('tapehiss')]);

    await userEvent.click(screen.getByRole('button', { name: 'Remove tapehiss as a moderator' }));

    expect(
      screen.getByRole('alertdialog', { name: 'Remove tapehiss as a moderator?' })
    ).toHaveAccessibleDescription(
      'They will no longer approve messages or remove members. You can make them a moderator again.'
    );
  });

  it('takes no role back for the question being asked', async () => {
    renderList([moderator('tapehiss')]);

    await userEvent.click(screen.getByRole('button', { name: 'Remove tapehiss as a moderator' }));

    expect(onRemove).not.toHaveBeenCalled();
  });

  it('takes no role back when the admin cancels', async () => {
    renderList([moderator('tapehiss')]);
    await userEvent.click(screen.getByRole('button', { name: 'Remove tapehiss as a moderator' }));

    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(onRemove).not.toHaveBeenCalled();
  });

  it('takes the role back by username once the admin says yes', async () => {
    renderList([moderator('tapehiss')]);

    await pressAndConfirm('Remove tapehiss as a moderator', 'Remove moderator');

    expect(onRemove.mock.calls).toEqual([['tapehiss']]);
  });

  it('holds its buttons while a change is on its way', () => {
    renderList([moderator('tapehiss')], true);

    expect(screen.getByRole('button', { name: 'Remove tapehiss as a moderator' })).toBeDisabled();
  });
});

describe('BoardRemovedList', () => {
  const renderList = (members: BoardMemberRow[], isWorking = false) =>
    render(<BoardRemovedList removed={members} isWorking={isWorking} onRestore={onRestore} />);

  it('lists the removed members with the day they were removed', () => {
    renderList([removed('rowdy')]);

    const list = screen.getByRole('list', { name: 'Removed from the board' });
    expect(within(list).getByText('rowdy')).toBeInTheDocument();
    expect(list.querySelector('time')).toHaveAttribute('datetime', '2026-12-10T18:30:00.000Z');
  });

  it('says nobody is removed when nobody is', () => {
    renderList([]);

    expect(screen.getByText('Nobody is removed from the board.')).toBeInTheDocument();
  });

  it('asks to let a member back, handing the member', async () => {
    const member = removed(null, 'id-9');
    renderList([member]);

    await userEvent.click(
      screen.getByRole('button', { name: 'Let this member back on the board' })
    );

    expect(onRestore.mock.calls).toEqual([[member]]);
  });

  it('holds its buttons while a change is on its way', () => {
    renderList([removed('rowdy')], true);

    expect(screen.getByRole('button', { name: 'Let rowdy back on the board' })).toBeDisabled();
  });
});
