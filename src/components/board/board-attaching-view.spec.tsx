/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { toast } from 'sonner';

import { useBoardAttachingQuery } from '@/hooks/queries/use-board-attaching-query';
import {
  allowBoardAttachingAction,
  disallowBoardAttachingAction,
  exemptBoardAttachingAction,
} from '@/lib/actions/board-attaching-actions';
import { createQueryWrapper } from '@/test-utils/create-query-wrapper';

import { BoardAttachingView } from './board-attaching-view';
import { TOPIC_ID, boardViewerFixture, boardViewerStateFixture } from './board-fixtures';

// The board runs its actions with `useBoardAction`, which holds the router for the entries that read the page again.
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock('@/hooks/queries/use-board-attaching-query', () => ({ useBoardAttachingQuery: vi.fn() }));
vi.mock('@/lib/actions/board-attaching-actions', () => ({
  allowBoardAttachingAction: vi.fn(),
  disallowBoardAttachingAction: vi.fn(),
  exemptBoardAttachingAction: vi.fn(),
}));

const query = vi.mocked(useBoardAttachingQuery);
const allow = vi.mocked(allowBoardAttachingAction);
const disallow = vi.mocked(disallowBoardAttachingAction);
const exempt = vi.mocked(exemptBoardAttachingAction);
const DONE = { success: true as const, data: { username: 'fan' } };

/** What the read answers. With no `data` it has read nothing yet. */
const state = (overrides: object): never =>
  ({ data: undefined, isError: false, refetch: vi.fn(), ...overrides }) as never;

const moderator = boardViewerStateFixture({
  viewer: boardViewerFixture({ isModerator: true, attaches: 'freely' }),
});

const renderView = (viewerState = moderator) =>
  render(<BoardAttachingView viewerState={viewerState} topicId={TOPIC_ID} />, {
    wrapper: createQueryWrapper(),
  });

/** Type a username into the form and send it. */
const letAttach = async (username: string): Promise<void> => {
  await userEvent.type(screen.getByRole('textbox', { name: 'Username' }), username);
  await userEvent.click(screen.getByRole('button', { name: 'Let attach' }));
};

beforeEach(() => {
  query.mockReset();
  [allow, disallow, exempt].forEach((action) => action.mockReset().mockResolvedValue(DONE));
  vi.mocked(toast.success).mockReset();
  vi.mocked(toast.error).mockReset();
  query.mockReturnValue(state({ data: [] }));
});

describe('BoardAttachingView', () => {
  it('shows a member nothing, and reads nothing for them', () => {
    renderView(boardViewerStateFixture());

    expect(screen.getByText('Only moderators can see who can attach.')).toBeInTheDocument();
    expect(query.mock.calls.at(-1)?.[0]).toMatchObject({ enabled: false });
  });

  it('gives a member no form to let anyone attach', () => {
    renderView(boardViewerStateFixture());

    expect(screen.queryByRole('button', { name: 'Let attach' })).not.toBeInTheDocument();
  });

  it('says the list is loading', () => {
    query.mockReturnValue(state({ data: undefined }));

    renderView();

    expect(screen.getByRole('status', { name: 'Loading who can attach' })).toBeInTheDocument();
  });

  it('says the list is loading while who is looking is not known yet, and offers no form', () => {
    render(<BoardAttachingView viewerState={undefined} topicId={TOPIC_ID} />, {
      wrapper: createQueryWrapper(),
    });

    expect(screen.getByRole('status', { name: 'Loading who can attach' })).toBeInTheDocument();
    expect(screen.queryByText('Only moderators can see who can attach.')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Let attach' })).not.toBeInTheDocument();
  });

  it('says the list did not load', () => {
    query.mockReturnValue(state({ isError: true }));

    renderView();

    expect(screen.getByRole('alert')).toHaveTextContent('Who can attach did not load.');
  });

  it('says at the pane’s foot that changes to who can attach are not loading, and offers another try', () => {
    // A list read with nobody in it, and then a read that failed.
    query.mockReturnValue(state({ data: [], isError: true }));

    renderView();

    const line = screen.getByRole('status');
    // Nothing reads the list again by itself, so the line promises no other try.
    expect(line.textContent).toBe('New changes to who can attach are not loading right now.');
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
    // Outside the part that scrolls, so it shows wherever the reader is in the list.
    const scroller = screen.getByText('No member can attach yet').closest('.overflow-y-auto');
    expect(scroller).not.toContainElement(line);
  });

  it('says no member can attach yet, and that moderators always can', () => {
    renderView();

    expect(screen.getByText('No member can attach yet')).toBeInTheDocument();
    expect(screen.getByText(/Moderators and admins always can/)).toBeInTheDocument();
  });

  it('lets the named user attach, and says so', async () => {
    renderView();

    await letAttach('fan');

    expect(allow.mock.calls).toEqual([[{ username: 'fan' }]]);
    expect(vi.mocked(toast.success).mock.calls).toEqual([['fan can now attach.']]);
  });

  it('forgives the @ a pasted username carries', async () => {
    renderView();

    await letAttach('@fan');

    expect(allow.mock.calls).toEqual([[{ username: 'fan' }]]);
  });

  it('empties the form once the user is let attach', async () => {
    renderView();

    await letAttach('fan');

    expect(screen.getByRole('textbox', { name: 'Username' })).toHaveValue('');
  });

  it('asks for a username before it sends anything', async () => {
    renderView();

    await userEvent.click(screen.getByRole('button', { name: 'Let attach' }));

    expect(screen.getByRole('alert')).toHaveTextContent('Enter a username.');
    expect(allow).not.toHaveBeenCalled();
  });

  it('says under the field why the named user was refused, and keeps what was typed', async () => {
    allow.mockResolvedValueOnce({
      success: false,
      error: 'That user can already attach.',
      code: 'INVALID_INPUT',
      fieldErrors: { username: ['That user can already attach.'] },
    });
    renderView();

    await letAttach('fan');

    expect(screen.getByRole('alert')).toHaveTextContent('That user can already attach.');
    expect(screen.getByRole('textbox', { name: 'Username' })).toHaveValue('fan');
    expect(toast.success).not.toHaveBeenCalled();
  });
});
