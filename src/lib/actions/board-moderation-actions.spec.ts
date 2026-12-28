/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { revalidatePath } from 'next/cache';

import { gateAction } from '@/lib/auth/action-gate';
import { BoardModerationService } from '@/lib/services/board-moderation-service';
import { BoardForbiddenError, BoardRuleError } from '@/lib/services/board-rules';
import { BoardStandingService } from '@/lib/services/board-standing-service';
import { BoardViewerService } from '@/lib/services/board-viewer-service';
import type { BoardViewer } from '@/lib/types/domain/board';
import { logSecurityEvent } from '@/lib/utils/audit-log';

import {
  decideBoardMessageAction,
  grantBoardModeratorAction,
  kickBoardMemberAction,
  makeBoardSuperUserAction,
  removeBoardModeratorAction,
  restoreBoardMemberAction,
} from './board-moderation-actions';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/auth/action-gate');
vi.mock('@/lib/config/rate-limit-tiers', () => ({
  boardActionLimiter: { check: vi.fn() },
  BOARD_ACTION_LIMIT: 60,
}));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('@/lib/utils/audit-log', () => ({ logSecurityEvent: vi.fn() }));
vi.mock('@/lib/utils/logger', () => ({
  loggers: { board: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() } },
}));
vi.mock('@/lib/services/board-viewer-service', () => ({
  BoardViewerService: { resolve: vi.fn() },
}));
vi.mock('@/lib/services/board-moderation-service', () => ({
  BoardModerationService: { decide: vi.fn() },
}));
vi.mock('@/lib/services/board-standing-service', () => ({
  BoardStandingService: {
    grantModerator: vi.fn(),
    removeModerator: vi.fn(),
    makeSuperUser: vi.fn(),
    removeMember: vi.fn(),
    restoreMember: vi.fn(),
  },
}));

const USER_ID = 'a'.repeat(24);
const ID = 'b'.repeat(24);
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
const MODERATORS_PATH = '/admin/community/moderators';
/** The two pages that list who is removed: the admin's, and the moderators'. */
const REMOVED_LISTS = [[MODERATORS_PATH], ['/community/removed-members']];

beforeEach(() => {
  vi.mocked(gateAction).mockResolvedValue({ success: true, session: { user } as never });
  vi.mocked(BoardViewerService.resolve).mockResolvedValue(viewer);
});

describe.each([
  [
    'decideBoardMessageAction',
    decideBoardMessageAction,
    { messageId: ID, status: 'APPROVED' },
    'signed-in',
  ],
  ['kickBoardMemberAction', kickBoardMemberAction, { userId: ID }, 'signed-in'],
  ['makeBoardSuperUserAction', makeBoardSuperUserAction, { messageId: ID }, 'signed-in'],
  ['grantBoardModeratorAction', grantBoardModeratorAction, { emailOrUsername: 'fan' }, 'admin'],
  ['removeBoardModeratorAction', removeBoardModeratorAction, { username: 'fan' }, 'admin'],
  ['restoreBoardMemberAction', restoreBoardMemberAction, { userId: ID }, 'signed-in'],
] as const)('%s', (_name, action, input, access) => {
  it(`crosses the gate as ${access}`, async () => {
    await action(input);

    expect(vi.mocked(gateAction).mock.calls).toEqual([[access]]);
  });

  it('answers the gate’s refusal and changes nothing', async () => {
    vi.mocked(gateAction).mockResolvedValue(REFUSAL);

    await expect(action(input)).resolves.toEqual(REFUSAL);
    expect(BoardModerationService.decide).not.toHaveBeenCalled();
    expect(BoardStandingService.removeMember).not.toHaveBeenCalled();
    expect(BoardStandingService.makeSuperUser).not.toHaveBeenCalled();
    expect(BoardStandingService.grantModerator).not.toHaveBeenCalled();
    expect(BoardStandingService.removeModerator).not.toHaveBeenCalled();
    expect(BoardStandingService.restoreMember).not.toHaveBeenCalled();
  });

  it('refuses input of the wrong shape', async () => {
    await expect(action({} as never)).resolves.toMatchObject({
      success: false,
      code: 'INVALID_INPUT',
    });
  });
});

describe('decideBoardMessageAction', () => {
  it('records the moderator’s decision and answers the message', async () => {
    const view = { id: ID, status: 'APPROVED' };
    vi.mocked(BoardModerationService.decide).mockResolvedValueOnce(view as never);

    await expect(decideBoardMessageAction({ messageId: ID, status: 'APPROVED' })).resolves.toEqual({
      success: true,
      data: view,
    });
    expect(vi.mocked(BoardModerationService.decide).mock.calls).toEqual([[viewer, ID, 'APPROVED']]);
  });

  it('answers forbidden to a member who is not a moderator', async () => {
    vi.mocked(BoardModerationService.decide).mockRejectedValueOnce(new BoardForbiddenError());

    await expect(decideBoardMessageAction({ messageId: ID, status: 'REMOVED' })).resolves.toEqual(
      REFUSAL
    );
  });
});

describe('kickBoardMemberAction', () => {
  it('removes the member from the board', async () => {
    await expect(kickBoardMemberAction({ userId: ID })).resolves.toEqual({
      success: true,
      data: { userId: ID },
    });
    expect(vi.mocked(BoardStandingService.removeMember).mock.calls).toEqual([[viewer, ID]]);
    expect(vi.mocked(revalidatePath).mock.calls).toEqual(REMOVED_LISTS);
  });
});

describe('grantBoardModeratorAction', () => {
  const grant = vi.mocked(BoardStandingService.grantModerator);

  it.each([
    ['their username', ' fan ', { username: 'fan' }],
    ['their email', ' Fan@Example.com ', { email: 'Fan@Example.com' }],
  ])(
    'makes the user named by %s a moderator, answers their username and refreshes the list',
    async (_name, emailOrUsername, key) => {
      grant.mockResolvedValueOnce('tapehiss');

      await expect(grantBoardModeratorAction({ emailOrUsername })).resolves.toEqual({
        success: true,
        data: { username: 'tapehiss' },
      });
      expect(grant.mock.calls).toEqual([[key]]);
      expect(vi.mocked(revalidatePath).mock.calls).toEqual([[MODERATORS_PATH]]);
    }
  );

  it('puts the service’s refusal on the field the user is named in', async () => {
    grant.mockRejectedValueOnce(new BoardRuleError('NOT_FOUND', 'No user has that email.'));

    await expect(
      grantBoardModeratorAction({ emailOrUsername: 'ghost@example.com' })
    ).resolves.toEqual({
      success: false,
      error: 'No user has that email.',
      code: 'NOT_FOUND',
      fieldErrors: { emailOrUsername: ['No user has that email.'] },
    });
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it('says on that field what to enter, of what is neither an email nor a username', async () => {
    await expect(
      grantBoardModeratorAction({ emailOrUsername: 'tape hiss' })
    ).resolves.toMatchObject({
      fieldErrors: { emailOrUsername: ['Enter an email or a username.'] },
    });
    expect(grant).not.toHaveBeenCalled();
  });
});

describe('removeBoardModeratorAction', () => {
  const remove = vi.mocked(BoardStandingService.removeModerator);

  it('returns the named moderator to a member and refreshes the admin’s list', async () => {
    await expect(removeBoardModeratorAction({ username: ' fan ' })).resolves.toEqual({
      success: true,
      data: { username: 'fan' },
    });
    expect(remove.mock.calls).toEqual([['fan']]);
    expect(vi.mocked(revalidatePath).mock.calls).toEqual([[MODERATORS_PATH]]);
  });

  it('puts the service’s refusal on the username field', async () => {
    remove.mockRejectedValueOnce(new BoardRuleError('NOT_FOUND', 'No user has that username.'));

    await expect(removeBoardModeratorAction({ username: 'ghost' })).resolves.toEqual({
      success: false,
      error: 'No user has that username.',
      code: 'NOT_FOUND',
      fieldErrors: { username: ['No user has that username.'] },
    });
    expect(revalidatePath).not.toHaveBeenCalled();
  });
});

describe('restoreBoardMemberAction', () => {
  it('lets the member back, as the moderator who asked, and refreshes both lists', async () => {
    await expect(restoreBoardMemberAction({ userId: ID })).resolves.toEqual({
      success: true,
      data: { userId: ID },
    });
    expect(vi.mocked(BoardStandingService.restoreMember).mock.calls).toEqual([[viewer, ID]]);
    expect(vi.mocked(revalidatePath).mock.calls).toEqual(REMOVED_LISTS);
  });

  // Letting back leaves no stamp on the member's row, so the audit log holds it.
  it('records who let whom back', async () => {
    await restoreBoardMemberAction({ userId: ID });

    expect(vi.mocked(logSecurityEvent).mock.calls).toEqual([
      [{ event: 'board.member.restored', userId: viewer.id, metadata: { userId: ID } }],
    ]);
  });

  it('answers forbidden to a member who is not a moderator, and records nothing', async () => {
    vi.mocked(BoardStandingService.restoreMember).mockRejectedValueOnce(new BoardForbiddenError());

    await expect(restoreBoardMemberAction({ userId: ID })).resolves.toEqual(REFUSAL);
    expect(revalidatePath).not.toHaveBeenCalled();
    expect(logSecurityEvent).not.toHaveBeenCalled();
  });
});

describe('makeBoardSuperUserAction', () => {
  it('makes the author of the message a super user', async () => {
    await expect(makeBoardSuperUserAction({ messageId: ID })).resolves.toEqual({
      success: true,
      data: { messageId: ID },
    });
    expect(vi.mocked(BoardStandingService.makeSuperUser).mock.calls).toEqual([[viewer, ID]]);
  });
});
