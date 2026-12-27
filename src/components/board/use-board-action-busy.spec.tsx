/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { act, waitFor } from '@testing-library/react';
import { toast } from 'sonner';

import { postBoardMessageAction } from '@/lib/actions/board-actions';
import {
  decideBoardMessageAction,
  kickBoardMemberAction,
  restoreBoardMemberAction,
} from '@/lib/actions/board-moderation-actions';
import { openBoardActionPage, startBoardRun } from '@/test-utils/board-action-page';
import { fakeAction } from '@/test-utils/fake-action';

import { BOARD_ACTIONS } from './board-action-entries';
import { useBoardAction } from './use-board-action';

/**
 * For how long a run is busy, and when it says what was done. The query
 * client is the real one, as in `use-board-action-reads.spec.tsx`; the
 * Server Actions, the toast and the router are faked.
 */

const refresh = vi.hoisted(() => vi.fn());

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }));
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock('@/lib/actions/board-actions', () => ({ postBoardMessageAction: vi.fn() }));
vi.mock('@/lib/actions/board-archive-actions', () => ({}));
vi.mock('@/lib/actions/board-moderation-actions', () => ({
  decideBoardMessageAction: vi.fn(),
  kickBoardMemberAction: vi.fn(),
  restoreBoardMemberAction: vi.fn(),
}));
// The entries name every Server Action the board runs; these three files' are not run here.
vi.mock('@/lib/actions/board-attaching-actions', () => ({}));
vi.mock('@/lib/actions/board-attachment-actions', () => ({}));
vi.mock('@/lib/actions/submit-abuse-report-action', () => ({}));

const ANSWERED_WELL = { success: true, data: {} };
const REFUSED = { success: false, error: 'That is not allowed.', code: 'FORBIDDEN' };
const BOARD_RE_READ = { topics: 1, draft: 1, reported: 0 };
const REPORTED_RE_READ = { topics: 0, draft: 0, reported: 1 };
const DONE = 'rowdy is back on the board.';
const ID = 'a'.repeat(24);
const DECISION = { messageId: ID, status: 'APPROVED' } as const;
const MESSAGE = { topicId: ID, parentId: null, bodyHtml: '<p>Hello</p>' };
const MEMBER = { userId: ID };

/** A held message's Approve and Remove, the composer, and the two admin pages. */
const openDecide = () => openBoardActionPage(() => useBoardAction(BOARD_ACTIONS.decide));
const openPost = () => openBoardActionPage(() => useBoardAction(BOARD_ACTIONS.post));
const openRestore = () => openBoardActionPage(() => useBoardAction(BOARD_ACTIONS.restore));
const openKickOfTheReported = () =>
  openBoardActionPage(() => useBoardAction(BOARD_ACTIONS.kick, { at: 'reportedMembers' }));

beforeEach(() => {
  vi.resetAllMocks();
});

describe('useBoardAction: how long a run is busy', () => {
  it('is not busy before it runs', async () => {
    const { control } = await openDecide();

    expect(control.current.busy).toBe(false);
  });

  it('is busy while its action is on its way, and free once it has answered', async () => {
    const { promise, resolve } = Promise.withResolvers<unknown>();
    fakeAction(decideBoardMessageAction).mockReturnValueOnce(promise);
    const { control } = await openDecide();

    const run = startBoardRun(() => control.current.run(DECISION));
    const busyOnItsWay = control.current.busy;
    resolve(REFUSED);
    await act(() => run.promise);

    expect([busyOnItsWay, control.current.busy]).toEqual([true, false]);
  });

  it('stays busy while what it changed is read again', async () => {
    fakeAction(decideBoardMessageAction).mockResolvedValueOnce(ANSWERED_WELL);
    const { control, reReads, holdReReads } = await openDecide();
    const answer = holdReReads();

    const run = startBoardRun(() => control.current.run(DECISION));
    await waitFor(() => expect(reReads()).toEqual(BOARD_RE_READ));
    const busyWhileReading = control.current.busy;
    answer();
    await act(() => run.promise);

    expect([busyWhileReading, control.current.busy]).toEqual([true, false]);
  });

  it('is free once a request never arrived', async () => {
    fakeAction(decideBoardMessageAction).mockRejectedValueOnce(new TypeError('Failed to fetch'));
    const { control } = await openDecide();

    const run = startBoardRun(() => control.current.run(DECISION));
    const busyOnItsWay = control.current.busy;
    await act(() => run.promise);

    expect([busyOnItsWay, control.current.busy]).toEqual([true, false]);
  });

  it('stays busy until the last of two runs has ended', async () => {
    const first = Promise.withResolvers<unknown>();
    const second = Promise.withResolvers<unknown>();
    fakeAction(postBoardMessageAction)
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise);
    const { control } = await openPost();

    const firstRun = startBoardRun(() => control.current.run(MESSAGE));
    const secondRun = startBoardRun(() => control.current.run(MESSAGE));
    const busyWithBoth = control.current.busy;
    first.resolve(REFUSED);
    await act(() => firstRun.promise);
    const busyWithOneLeft = control.current.busy;
    second.resolve(REFUSED);
    await act(() => secondRun.promise);

    expect([busyWithBoth, busyWithOneLeft, control.current.busy]).toEqual([true, true, false]);
  });
});

describe('useBoardAction: saying what was done', () => {
  it('says it once the action answers well, before what it reads again has answered', async () => {
    fakeAction(kickBoardMemberAction).mockResolvedValueOnce(ANSWERED_WELL);
    const { control, reReads, holdReReads } = await openKickOfTheReported();
    const answer = holdReReads();

    const run = startBoardRun(() =>
      control.current.run(MEMBER, { done: 'rowdy is removed from the board.' })
    );
    await waitFor(() => expect(reReads()).toEqual(REPORTED_RE_READ));
    const saidWhileReading = [...vi.mocked(toast.success).mock.calls];
    answer();
    await act(() => run.promise);

    expect(saidWhileReading).toEqual([['rowdy is removed from the board.']]);
  });

  it('says it before the page is read again', async () => {
    const saidWhenRead: unknown[][] = [];
    refresh.mockImplementationOnce(() => {
      saidWhenRead.push(...vi.mocked(toast.success).mock.calls);
    });
    fakeAction(restoreBoardMemberAction).mockResolvedValueOnce(ANSWERED_WELL);
    const { control } = await openRestore();

    await act(() => control.current.run(MEMBER, { done: DONE }));

    expect(saidWhenRead).toEqual([[DONE]]);
  });

  it('says it once, and no refusal with it', async () => {
    fakeAction(restoreBoardMemberAction).mockResolvedValueOnce(ANSWERED_WELL);
    const { control } = await openRestore();

    await act(() => control.current.run(MEMBER, { done: DONE }));

    expect([vi.mocked(toast.success).mock.calls, vi.mocked(toast.error).mock.calls]).toEqual([
      [[DONE]],
      [],
    ]);
  });

  it('does not say it when the action refuses', async () => {
    fakeAction(restoreBoardMemberAction).mockResolvedValueOnce(REFUSED);
    const { control } = await openRestore();

    await act(() => control.current.run(MEMBER, { done: DONE }));

    expect(vi.mocked(toast.success).mock.calls).toEqual([]);
  });
});
