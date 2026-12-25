/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { toast } from 'sonner';

import { useBoardAttachingQuery } from '@/hooks/queries/use-board-attaching-query';
import {
  allowBoardAttachingAction,
  disallowBoardAttachingAction,
  exemptBoardAttachingAction,
} from '@/lib/actions/board-attaching-actions';
import { boardReReadsPage } from '@/test-utils/board-re-reads';
import { pendingAction, pressAndConfirm } from '@/test-utils/press-and-confirm';

import { BoardAttachingView } from './board-attaching-view';
import { TOPIC_ID, boardViewerFixture, boardViewerStateFixture } from './board-fixtures';

/**
 * A change to who can attach as it runs: what the view holds while it is
 * on its way, what is said when it never arrived or names no field, what
 * is read again, and when the moderator is told it is done. What the view
 * shows and asks is in `board-attaching-view.spec.tsx` and
 * `board-attaching-view-list.spec.tsx`.
 */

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

const allow = vi.mocked(allowBoardAttachingAction);
const disallow = vi.mocked(disallowBoardAttachingAction);
const exempt = vi.mocked(exemptBoardAttachingAction);
const DONE = { success: true as const, data: { username: 'fan' } };
const NOT_REACHED = 'We could not reach the board. Check your connection and try again.';
/** A refusal whose words for the username are not its own, as a Zod failure's are not. */
const NAMES_THE_USERNAME = {
  success: false as const,
  error: 'Check the highlighted fields and try again.',
  code: 'VALIDATION' as const,
  fieldErrors: { username: ['No member has that username.'] },
};

const admin = boardViewerStateFixture({
  viewer: boardViewerFixture({ isAdmin: true, isModerator: true, attaches: 'freely' }),
});

/** Show an admin the view with fan on the list. */
const renderView = () => {
  vi.mocked(useBoardAttachingQuery).mockReturnValue({
    data: [{ userId: 'id-fan', username: 'fan', exempt: false }],
    isError: false,
    refetch: vi.fn(),
  } as never);
  const page = boardReReadsPage();
  render(<BoardAttachingView viewerState={admin} topicId={TOPIC_ID} />, { wrapper: page.wrapper });

  return page;
};

const letAttach = async (username: string): Promise<void> => {
  await userEvent.type(screen.getByRole('textbox', { name: 'Username' }), username);
  await userEvent.click(screen.getByRole('button', { name: 'Let attach' }));
};

const stopFan = (): Promise<void> =>
  pressAndConfirm('Stop letting fan attach', 'Stop letting attach');

/** Whether each of the view's three controls is off: the form's button, the switch, and Stop. */
const off = (): boolean[] =>
  [
    screen.getByRole('button', { name: 'Let attach' }),
    screen.getByRole('switch', { name: 'Exempt fan from approval' }),
    screen.getByRole('button', { name: 'Stop letting fan attach' }),
  ].map((control) => control.hasAttribute('disabled'));

const said = (): unknown[][][] => [
  vi.mocked(toast.error).mock.calls,
  vi.mocked(toast.success).mock.calls,
];

beforeEach(() => {
  [allow, disallow, exempt].forEach((action) => action.mockReset());
  vi.mocked(toast.success).mockReset();
  vi.mocked(toast.error).mockReset();
});

describe('BoardAttachingView, a change as it runs', () => {
  it('holds the form, the switch and Stop while a change is on its way, and frees them after', async () => {
    const { running, settle } = pendingAction();
    exempt.mockReturnValueOnce(running.then(() => DONE));
    renderView();

    await userEvent.click(screen.getByRole('switch', { name: 'Exempt fan from approval' }));
    const onItsWay = off();
    settle();

    await waitFor(() => expect(off()).toEqual([false, false, false]));
    expect(onItsWay).toEqual([true, true, true]);
  });

  it('says under the field that the board could not be reached, and in no toast', async () => {
    allow.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    renderView();

    await letAttach('fan');

    expect(await screen.findByRole('alert')).toHaveTextContent(NOT_REACHED);
    expect(said()).toEqual([[], []]);
  });

  it('says under the field what the refusal said of the username', async () => {
    allow.mockResolvedValueOnce(NAMES_THE_USERNAME);
    renderView();

    await letAttach('fan');

    expect(await screen.findByRole('alert')).toHaveTextContent('No member has that username.');
  });

  it('says in a toast that the board could not be reached, for a change from the list', async () => {
    disallow.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    renderView();

    await stopFan();

    await waitFor(() => expect(said()).toEqual([[[NOT_REACHED]], []]));
  });

  it.each([
    ['taking the leave back', disallow, stopFan],
    [
      'an exemption',
      exempt,
      () => userEvent.click(screen.getByRole('switch', { name: 'Exempt fan from approval' })),
    ],
  ])(
    'says the refusal itself in the toast for %s, not what it said of a field',
    async (_, action, press) => {
      action.mockResolvedValueOnce(NAMES_THE_USERNAME);
      renderView();

      await press();

      await waitFor(() => expect(said()).toEqual([[[NAMES_THE_USERNAME.error]], []]));
    }
  );

  it('reads the board again once a member is let attach, and says so only then', async () => {
    allow.mockResolvedValueOnce(DONE);
    const { reReads, holdNextReRead } = renderView();
    const answerReRead = holdNextReRead();

    await letAttach('fan');
    await waitFor(() => expect(reReads()).toEqual([['board']]));
    const saidWhileReading = said().map((calls) => [...calls]);
    answerReRead();

    await waitFor(() => expect(said()).toEqual([[], [['fan can now attach.']]]));
    expect(saidWhileReading).toEqual([[], []]);
  });

  it('reads nothing again for a change that was refused', async () => {
    allow.mockResolvedValueOnce(NAMES_THE_USERNAME);
    const { reReads } = renderView();

    await letAttach('fan');

    await screen.findByRole('alert');
    expect(reReads()).toEqual([]);
  });
});
