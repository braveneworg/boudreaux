/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { renderHook } from '@testing-library/react';
import { toast } from 'sonner';

import { postBoardMessageAction, voteBoardMessageAction } from '@/lib/actions/board-actions';
import {
  allowBoardAttachingAction,
  disallowBoardAttachingAction,
  exemptBoardAttachingAction,
} from '@/lib/actions/board-attaching-actions';
import { kickBoardMemberAction } from '@/lib/actions/board-moderation-actions';
import { STALE_PAGE_MESSAGE } from '@/lib/utils/stale-server-action';
import { reloadToastCall, staleActionError } from '@/test-utils/stale-action-error';

import { useBoardActions } from './use-board-actions';

const invalidateQueries = vi.hoisted(() => vi.fn());

vi.mock('@tanstack/react-query', () => ({ useQueryClient: () => ({ invalidateQueries }) }));
vi.mock('sonner', () => ({ toast: { error: vi.fn() } }));
vi.mock('@/lib/actions/board-actions', () => ({
  createBoardTopicAction: vi.fn(),
  markBoardAnnouncementsReadAction: vi.fn(),
  postBoardMessageAction: vi.fn(),
  voteBoardMessageAction: vi.fn(),
}));
vi.mock('@/lib/actions/board-attaching-actions', () => ({
  allowBoardAttachingAction: vi.fn(),
  disallowBoardAttachingAction: vi.fn(),
  exemptBoardAttachingAction: vi.fn(),
}));
vi.mock('@/lib/actions/board-moderation-actions', () => ({
  decideBoardMessageAction: vi.fn(),
  kickBoardMemberAction: vi.fn(),
}));

const ID = 'c'.repeat(24);
const message = { topicId: ID, parentId: null, bodyHtml: '<p>hi</p>' };
const named = { success: true as const, data: { username: 'fan' } };

const actions = (): ReturnType<typeof useBoardActions> =>
  renderHook(() => useBoardActions()).result.current;

beforeEach(() => {
  invalidateQueries.mockReset();
  vi.mocked(toast.error).mockReset();
});

describe('useBoardActions', () => {
  it('posts a message and then refreshes the whole board', async () => {
    const posted = { success: true as const, data: { id: ID } as never };
    vi.mocked(postBoardMessageAction).mockResolvedValueOnce(posted);

    await expect(actions().post(message)).resolves.toEqual(posted);
    expect(vi.mocked(postBoardMessageAction).mock.calls).toEqual([[message]]);
    expect(invalidateQueries.mock.calls).toEqual([[{ queryKey: ['board'] }]]);
  });

  it('answers a refusal as it came, and refreshes nothing', async () => {
    const refused = {
      success: false as const,
      error: 'Write a message first.',
      code: 'INVALID_INPUT' as const,
    };
    vi.mocked(postBoardMessageAction).mockResolvedValueOnce(refused);

    await expect(actions().post(message)).resolves.toEqual(refused);
    expect(invalidateQueries).not.toHaveBeenCalled();
  });

  it('answers a failure to reach the server as a failure, never as a throw', async () => {
    vi.mocked(voteBoardMessageAction).mockRejectedValueOnce(new TypeError('Failed to fetch'));

    await expect(actions().vote({ messageId: ID, value: 1 })).resolves.toEqual({
      success: false,
      error: 'We could not reach the board. Check your connection and try again.',
      code: 'UNKNOWN',
    });
  });

  it('tells a reader whose page is older than the deploy to reload, with a button that does', async () => {
    vi.mocked(postBoardMessageAction).mockRejectedValueOnce(staleActionError());

    await expect(actions().post(message)).resolves.toEqual({
      success: false,
      error: STALE_PAGE_MESSAGE,
      code: 'STALE_PAGE',
    });
    expect(vi.mocked(toast.error).mock.calls).toEqual([reloadToastCall()]);
  });

  it('removes a member by their id', async () => {
    vi.mocked(kickBoardMemberAction).mockResolvedValueOnce({ success: true, data: { userId: ID } });

    await actions().kick(ID);

    expect(vi.mocked(kickBoardMemberAction).mock.calls).toEqual([[{ userId: ID }]]);
    expect(invalidateQueries).toHaveBeenCalledTimes(1);
  });

  it('lets a member attach by their username, and then refreshes the board', async () => {
    vi.mocked(allowBoardAttachingAction).mockResolvedValueOnce(named);

    await expect(actions().allowAttaching('fan')).resolves.toEqual(named);
    expect(vi.mocked(allowBoardAttachingAction).mock.calls).toEqual([[{ username: 'fan' }]]);
    expect(invalidateQueries).toHaveBeenCalledTimes(1);
  });

  it('takes a member’s leave to attach back by their username', async () => {
    vi.mocked(disallowBoardAttachingAction).mockResolvedValueOnce(named);

    await actions().disallowAttaching('fan');

    expect(vi.mocked(disallowBoardAttachingAction).mock.calls).toEqual([[{ username: 'fan' }]]);
    expect(invalidateQueries).toHaveBeenCalledTimes(1);
  });

  it.each([true, false])('sets a member’s exemption to %s by their username', async (exempt) => {
    vi.mocked(exemptBoardAttachingAction).mockResolvedValueOnce(named);

    await actions().exemptAttaching('fan', exempt);

    expect(vi.mocked(exemptBoardAttachingAction).mock.calls).toEqual([
      [{ username: 'fan', exempt }],
    ]);
    expect(invalidateQueries).toHaveBeenCalledTimes(1);
  });
});
