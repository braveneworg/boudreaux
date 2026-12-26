/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { BoardMemberRepository } from '@/lib/repositories/board-member-repository';
import { UserRepository } from '@/lib/repositories/user-repository';
import type { BoardMemberRecord } from '@/lib/types/domain/board-records';
import {
  BOARD_MEMBER_VIEWER,
  boardMemberRecord,
  boardRefusalOf,
  boardRuleRefusal,
} from '@/test-utils/board-record-fixtures';

import { BoardForbiddenError } from './board-rules';
import { BoardStandingService } from './board-standing-service';

// Who is made a super user (ADR-0039). The rest of who can attach is in
// `board-standing-service.spec.ts`.

vi.mock('server-only', () => ({}));
vi.mock('@/lib/repositories/board-member-repository', () => ({
  BoardMemberRepository: {
    findByUserId: vi.fn(),
    allowAttaching: vi.fn(),
    setAttachExempt: vi.fn(),
  },
}));
vi.mock('@/lib/repositories/board-moderation-repository', () => ({
  BoardModerationRepository: {},
}));
vi.mock('@/lib/repositories/user-repository', () => ({ UserRepository: { findById: vi.fn() } }));
vi.mock('@/lib/repositories/board-attachment-repository', () => ({
  BoardAttachmentRepository: {},
}));
vi.mock('@/lib/repositories/board-picture-repository', () => ({ BoardPictureRepository: {} }));
vi.mock('@/lib/repositories/board-message-repository', () => ({ BoardMessageRepository: {} }));
vi.mock('@/lib/services/submission-attachment-store', () => ({ attachmentStore: {} }));

const USER_ID = 'a'.repeat(24);
const AT = new Date('2026-12-10T00:00:00.000Z');
const NOW = new Date('2026-12-19T08:00:00.000Z');
const moderator = { ...BOARD_MEMBER_VIEWER, isModerator: true, attaches: 'freely' as const };
const leave = { attachAllowedAt: AT, attachAllowedBy: 'u9' };

const members = vi.mocked(BoardMemberRepository);

const stored = (member: BoardMemberRecord | null, role = 'user'): void => {
  vi.mocked(UserRepository.findById).mockResolvedValueOnce({ id: USER_ID, role } as never);
  members.findByUserId.mockResolvedValueOnce(member);
};

describe('BoardStandingService.makeSuperUser', () => {
  it('lets a member with no leave attach first, then exempts them', async () => {
    stored(null);

    await BoardStandingService.makeSuperUser(moderator, USER_ID, NOW);

    expect(members.allowAttaching.mock.calls).toEqual([[USER_ID, moderator.id, NOW]]);
    expect(members.setAttachExempt.mock.calls).toEqual([[USER_ID, { by: moderator.id, at: NOW }]]);
    expect(members.allowAttaching.mock.invocationCallOrder[0]).toBeLessThan(
      members.setAttachExempt.mock.invocationCallOrder[0] ?? 0
    );
  });

  it('keeps the leave of a member who has one, and only exempts them', async () => {
    stored(boardMemberRecord(leave));

    await BoardStandingService.makeSuperUser(moderator, USER_ID, NOW);

    expect(members.allowAttaching).not.toHaveBeenCalled();
    expect(members.setAttachExempt).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['a super user', boardMemberRecord({ ...leave, attachExemptAt: AT }), 'user'],
    ['a moderator', boardMemberRecord({ role: 'MODERATOR' }), 'user'],
    ['an admin', null, 'admin'],
  ])('leaves %s as they are', async (_who, member, role) => {
    stored(member, role);

    await BoardStandingService.makeSuperUser(moderator, USER_ID, NOW);

    expect([members.allowAttaching.mock.calls, members.setAttachExempt.mock.calls]).toEqual([
      [],
      [],
    ]);
  });

  it('refuses a member removed from the board', async () => {
    stored(boardMemberRecord({ removedAt: AT }));

    await expect(
      boardRefusalOf(BoardStandingService.makeSuperUser(moderator, USER_ID, NOW))
    ).resolves.toEqual(
      boardRuleRefusal(
        'That member was removed from the board. An admin has to let them back first.'
      )
    );
    expect(members.setAttachExempt).not.toHaveBeenCalled();
  });

  it('refuses a user who is gone', async () => {
    vi.mocked(UserRepository.findById).mockResolvedValueOnce(null);

    await expect(
      boardRefusalOf(BoardStandingService.makeSuperUser(moderator, USER_ID, NOW))
    ).resolves.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('refuses a member who is not a moderator', async () => {
    await expect(
      BoardStandingService.makeSuperUser(BOARD_MEMBER_VIEWER, USER_ID, NOW)
    ).rejects.toBeInstanceOf(BoardForbiddenError);
    expect(UserRepository.findById).not.toHaveBeenCalled();
  });
});
