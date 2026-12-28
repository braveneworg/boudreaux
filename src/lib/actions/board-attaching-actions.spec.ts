/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { gateAction } from '@/lib/auth/action-gate';
import { BoardForbiddenError, BoardRuleError } from '@/lib/services/board-rules';
import { BoardStandingService } from '@/lib/services/board-standing-service';
import { BoardViewerService } from '@/lib/services/board-viewer-service';
import type { BoardViewer } from '@/lib/types/domain/board';

import {
  allowBoardAttachingAction,
  disallowBoardAttachingAction,
  exemptBoardAttachingAction,
} from './board-attaching-actions';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/auth/action-gate');
vi.mock('@/lib/config/rate-limit-tiers', () => ({
  boardActionLimiter: { check: vi.fn() },
  BOARD_ACTION_LIMIT: 60,
}));
vi.mock('@/lib/utils/logger', () => ({
  loggers: { board: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() } },
}));
vi.mock('@/lib/services/board-viewer-service', () => ({
  BoardViewerService: { resolve: vi.fn() },
}));
vi.mock('@/lib/services/board-standing-service', () => ({
  BoardStandingService: {
    allowAttaching: vi.fn(),
    disallowAttaching: vi.fn(),
    setAttachExempt: vi.fn(),
  },
}));

const USER_ID = 'a'.repeat(24);
const user = { id: USER_ID, username: 'ann', role: 'user' };
const viewer: BoardViewer = {
  id: USER_ID,
  username: 'ann',
  isAdmin: false,
  isModerator: true,
  isRemoved: false,
  attaches: 'freely',
};
const REFUSAL = { success: false as const, error: 'Unauthorized', code: 'FORBIDDEN' as const };

beforeEach(() => {
  vi.mocked(gateAction).mockResolvedValue({ success: true, session: { user } as never });
  vi.mocked(BoardViewerService.resolve).mockResolvedValue(viewer);
});

describe.each([
  ['allowBoardAttachingAction', allowBoardAttachingAction, { username: 'fan' }],
  ['disallowBoardAttachingAction', disallowBoardAttachingAction, { username: 'fan' }],
  ['exemptBoardAttachingAction', exemptBoardAttachingAction, { username: 'fan', exempt: true }],
] as const)('%s', (_name, action, input) => {
  it('crosses the gate as signed-in, since a moderator is a board role', async () => {
    await action(input);

    expect(vi.mocked(gateAction).mock.calls).toEqual([['signed-in']]);
  });

  it('answers the gate’s refusal and changes nothing', async () => {
    vi.mocked(gateAction).mockResolvedValueOnce(REFUSAL);

    await expect(action(input)).resolves.toEqual(REFUSAL);
    expect(BoardStandingService.allowAttaching).not.toHaveBeenCalled();
    expect(BoardStandingService.disallowAttaching).not.toHaveBeenCalled();
    expect(BoardStandingService.setAttachExempt).not.toHaveBeenCalled();
  });

  it('refuses input of the wrong shape', async () => {
    await expect(action({} as never)).resolves.toMatchObject({
      success: false,
      code: 'INVALID_INPUT',
    });
  });

  it('answers the username it acted on', async () => {
    await expect(action(input)).resolves.toEqual({ success: true, data: { username: 'fan' } });
  });
});

describe('allowBoardAttachingAction', () => {
  it('lets the named user attach, as the moderator who asked', async () => {
    await allowBoardAttachingAction({ username: ' fan ' });

    expect(vi.mocked(BoardStandingService.allowAttaching).mock.calls).toEqual([[viewer, 'fan']]);
  });

  it('answers forbidden to a member who is not a moderator', async () => {
    vi.mocked(BoardStandingService.allowAttaching).mockRejectedValueOnce(new BoardForbiddenError());

    await expect(allowBoardAttachingAction({ username: 'fan' })).resolves.toEqual(REFUSAL);
  });

  it('puts a refusal about the named user on the username field', async () => {
    vi.mocked(BoardStandingService.allowAttaching).mockRejectedValueOnce(
      new BoardRuleError('INVALID_INPUT', 'That user can already attach.')
    );

    await expect(allowBoardAttachingAction({ username: 'fan' })).resolves.toEqual({
      success: false,
      error: 'That user can already attach.',
      code: 'INVALID_INPUT',
      fieldErrors: { username: ['That user can already attach.'] },
    });
  });
});

describe('disallowBoardAttachingAction', () => {
  it('takes the named user’s leave to attach back, as the moderator who asked', async () => {
    await disallowBoardAttachingAction({ username: 'fan' });

    expect(vi.mocked(BoardStandingService.disallowAttaching).mock.calls).toEqual([[viewer, 'fan']]);
  });
});

describe('exemptBoardAttachingAction', () => {
  it('exempts the named user, as the moderator who asked', async () => {
    await exemptBoardAttachingAction({ username: 'fan', exempt: true });

    expect(vi.mocked(BoardStandingService.setAttachExempt).mock.calls).toEqual([
      [viewer, 'fan', true],
    ]);
  });

  it('stops exempting the named user', async () => {
    await exemptBoardAttachingAction({ username: 'fan', exempt: false });

    expect(vi.mocked(BoardStandingService.setAttachExempt).mock.calls).toEqual([
      [viewer, 'fan', false],
    ]);
  });

  it('answers forbidden to a member who is not a moderator', async () => {
    vi.mocked(BoardStandingService.setAttachExempt).mockRejectedValueOnce(
      new BoardForbiddenError()
    );

    await expect(exemptBoardAttachingAction({ username: 'fan', exempt: true })).resolves.toEqual(
      REFUSAL
    );
  });

  it('refuses an exemption that is neither on nor off', async () => {
    await expect(
      exemptBoardAttachingAction({ username: 'fan', exempt: 'yes' } as never)
    ).resolves.toMatchObject({ success: false, code: 'INVALID_INPUT' });
  });
});
