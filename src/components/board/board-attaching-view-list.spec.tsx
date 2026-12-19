/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { toast } from 'sonner';

import { useBoardAttachingQuery } from '@/hooks/queries/use-board-attaching-query';
import type { BoardAttachingRow } from '@/lib/types/domain/board';

import { BoardAttachingView } from './board-attaching-view';
import { TOPIC_ID, boardViewerFixture, boardViewerStateFixture } from './board-fixtures';

const actions = vi.hoisted(() => ({
  allowAttaching: vi.fn(),
  disallowAttaching: vi.fn(),
  exemptAttaching: vi.fn(),
}));

vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams() }));
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock('@/hooks/queries/use-board-attaching-query', () => ({ useBoardAttachingQuery: vi.fn() }));
vi.mock('./use-board-actions', () => ({ useBoardActions: () => actions }));

const query = vi.mocked(useBoardAttachingQuery);
const refetch = vi.fn();
const DONE = { success: true as const, data: { username: 'fan' } };

const row = (username: string | null, exempt = false): BoardAttachingRow => ({
  userId: `id-${username}`,
  username,
  exempt,
});

const state = (overrides: object): never =>
  ({ data: undefined, isPending: false, isError: false, refetch, ...overrides }) as never;

const moderator = boardViewerStateFixture({
  viewer: boardViewerFixture({ isModerator: true, attaches: 'freely' }),
});
const admin = boardViewerStateFixture({
  viewer: boardViewerFixture({ isAdmin: true, isModerator: true, attaches: 'freely' }),
});

const renderView = (viewerState = moderator) =>
  render(<BoardAttachingView viewerState={viewerState} topicId={TOPIC_ID} />);

const lists = (rows: BoardAttachingRow[]): void => {
  query.mockReturnValue(state({ data: rows }));
};

beforeEach(() => {
  query.mockReset();
  refetch.mockReset();
  Object.values(actions).forEach((action) => action.mockReset().mockResolvedValue(DONE));
  vi.mocked(toast.success).mockReset();
  vi.mocked(toast.error).mockReset();
  lists([]);
});

describe('BoardAttachingView, the members who can attach', () => {
  it('lists each member with whether what they attach waits for approval', () => {
    lists([row('fan'), row('dj', true)]);

    renderView();

    const [fan, dj] = within(
      screen.getByRole('list', { name: 'Members who can attach' })
    ).getAllByRole('listitem');
    expect(fan).toHaveTextContent('fan');
    expect(fan).toHaveTextContent('Held for approval');
    expect(dj).toHaveTextContent('dj');
    expect(dj).toHaveTextContent('Exempt from approval');
  });

  it('asks before it takes a member’s leave to attach back', async () => {
    lists([row('fan')]);
    renderView();

    await userEvent.click(screen.getByRole('button', { name: 'Stop letting fan attach' }));

    expect(screen.getByRole('alertdialog', { name: 'Stop letting fan attach?' })).toBeVisible();
    expect(actions.disallowAttaching).not.toHaveBeenCalled();
  });

  it('takes the leave back on a yes, and says so', async () => {
    lists([row('fan')]);
    renderView();

    await userEvent.click(screen.getByRole('button', { name: 'Stop letting fan attach' }));
    await userEvent.click(screen.getByRole('button', { name: 'Stop letting attach' }));

    expect(actions.disallowAttaching.mock.calls).toEqual([['fan']]);
    expect(vi.mocked(toast.success).mock.calls).toEqual([['fan can no longer attach.']]);
  });

  it('says in a toast why the leave was not taken back', async () => {
    actions.disallowAttaching.mockResolvedValueOnce({
      success: false,
      error: 'No moderator has let that user attach.',
      code: 'INVALID_INPUT',
    });
    lists([row('fan')]);
    renderView();

    await userEvent.click(screen.getByRole('button', { name: 'Stop letting fan attach' }));
    await userEvent.click(screen.getByRole('button', { name: 'Stop letting attach' }));

    expect(vi.mocked(toast.error).mock.calls).toEqual([['No moderator has let that user attach.']]);
  });

  it('gives a moderator who is not an admin no way to exempt a member', () => {
    lists([row('fan')]);

    renderView();

    expect(screen.queryByRole('switch')).not.toBeInTheDocument();
  });

  it('lets an admin exempt a member from approval, and says so', async () => {
    lists([row('fan')]);
    renderView(admin);

    await userEvent.click(screen.getByRole('switch', { name: 'Exempt fan from approval' }));

    expect(actions.exemptAttaching.mock.calls).toEqual([['fan', true]]);
    expect(vi.mocked(toast.success).mock.calls).toEqual([
      ['What fan attaches no longer waits for approval.'],
    ]);
  });

  it('lets an admin stop exempting a member, and says so', async () => {
    lists([row('dj', true)]);
    renderView(admin);

    await userEvent.click(screen.getByRole('switch', { name: 'Exempt dj from approval' }));

    expect(actions.exemptAttaching.mock.calls).toEqual([['dj', false]]);
    expect(vi.mocked(toast.success).mock.calls).toEqual([
      ['What dj attaches waits for approval again.'],
    ]);
  });

  it('shows an admin the exemption a member has', () => {
    lists([row('dj', true)]);

    renderView(admin);

    expect(screen.getByRole('switch', { name: 'Exempt dj from approval' })).toBeChecked();
  });

  it('gives a member whose account has no username no controls: both act by username', () => {
    lists([row(null)]);

    renderView(admin);

    const item = screen.getByRole('listitem');
    expect(item).toHaveTextContent('No username');
    expect(within(item).queryByRole('button')).not.toBeInTheDocument();
    expect(within(item).queryByRole('switch')).not.toBeInTheDocument();
  });
});
