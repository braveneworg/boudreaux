/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { renderHook } from '@testing-library/react';

import { postBoardMessageAction, voteBoardMessageAction } from '@/lib/actions/board-actions';
import { kickBoardMemberAction } from '@/lib/actions/board-moderation-actions';

import { useBoardActions } from './use-board-actions';

const invalidateQueries = vi.hoisted(() => vi.fn());

vi.mock('@tanstack/react-query', () => ({ useQueryClient: () => ({ invalidateQueries }) }));
vi.mock('@/lib/actions/board-actions', () => ({
  createBoardTopicAction: vi.fn(),
  markBoardAnnouncementsReadAction: vi.fn(),
  postBoardMessageAction: vi.fn(),
  voteBoardMessageAction: vi.fn(),
}));
vi.mock('@/lib/actions/board-moderation-actions', () => ({
  decideBoardMessageAction: vi.fn(),
  kickBoardMemberAction: vi.fn(),
}));

const ID = 'c'.repeat(24);
const message = { topicId: ID, parentId: null, bodyHtml: '<p>hi</p>' };

const actions = (): ReturnType<typeof useBoardActions> =>
  renderHook(() => useBoardActions()).result.current;

beforeEach(() => {
  invalidateQueries.mockReset();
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

  it('removes a member by their id', async () => {
    vi.mocked(kickBoardMemberAction).mockResolvedValueOnce({ success: true, data: { userId: ID } });

    await actions().kick(ID);

    expect(vi.mocked(kickBoardMemberAction).mock.calls).toEqual([[{ userId: ID }]]);
    expect(invalidateQueries).toHaveBeenCalledTimes(1);
  });
});
