/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { BoardMemberRepository } from '@/lib/repositories/board-member-repository';
import { BoardMessageRepository } from '@/lib/repositories/board-message-repository';
import { BoardPictureRepository } from '@/lib/repositories/board-picture-repository';
import { UserRepository } from '@/lib/repositories/user-repository';
import type { BoardMemberRecord } from '@/lib/types/domain/board-records';
import {
  BOARD_MEMBER_VIEWER,
  boardMemberRecord,
  boardMessageRecord,
  boardPictureRecord,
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
    allowAttachingExempt: vi.fn(),
    setAttachExempt: vi.fn(),
  },
}));
vi.mock('@/lib/repositories/board-moderation-repository', () => ({
  BoardModerationRepository: {},
}));
vi.mock('@/lib/repositories/user-repository', () => ({ UserRepository: { findById: vi.fn() } }));
vi.mock('@/lib/repositories/board-attachment-repository', () => ({
  BoardAttachmentRepository: { findByMessageIds: vi.fn(async () => []) },
}));
vi.mock('@/lib/repositories/board-picture-repository', () => ({
  BoardPictureRepository: { findByMessageIds: vi.fn() },
}));
vi.mock('@/lib/repositories/board-message-repository', () => ({
  BoardMessageRepository: { findById: vi.fn() },
}));
vi.mock('@/lib/services/submission-attachment-store', () => ({ attachmentStore: {} }));

const USER_ID = 'a'.repeat(24);
const MESSAGE_ID = 'd'.repeat(24);
const AT = new Date('2026-12-10T00:00:00.000Z');
const NOW = new Date('2026-12-19T08:00:00.000Z');
const moderator = { ...BOARD_MEMBER_VIEWER, isModerator: true, attaches: 'freely' as const };
const leave = { attachAllowedAt: AT, attachAllowedBy: 'u9' };

const members = vi.mocked(BoardMemberRepository);

const stored = (member: BoardMemberRecord | null, role = 'user'): void => {
  vi.mocked(UserRepository.findById).mockResolvedValueOnce({ id: USER_ID, role } as never);
  members.findByUserId.mockResolvedValueOnce(member);
};

const findMessage = vi.mocked(BoardMessageRepository.findById);
const findPictures = vi.mocked(BoardPictureRepository.findByMessageIds);

beforeEach(() => {
  findMessage.mockReset().mockResolvedValue(boardMessageRecord('m1', { authorId: USER_ID }));
  findPictures.mockReset().mockResolvedValue([boardPictureRecord('p1')]);
});

describe('BoardStandingService.makeSuperUser', () => {
  it('gives a member with no leave to attach that and the exemption, in one write', async () => {
    stored(null);

    await BoardStandingService.makeSuperUser(moderator, MESSAGE_ID, NOW);

    expect(members.allowAttachingExempt.mock.calls).toEqual([[USER_ID, moderator.id, NOW]]);
    expect(members.setAttachExempt).not.toHaveBeenCalled();
  });

  it('keeps the leave of a member who has one, and only exempts them', async () => {
    stored(boardMemberRecord(leave));

    await BoardStandingService.makeSuperUser(moderator, MESSAGE_ID, NOW);

    expect(members.allowAttachingExempt).not.toHaveBeenCalled();
    expect(members.setAttachExempt).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['a super user', boardMemberRecord({ ...leave, attachExemptAt: AT }), 'user'],
    ['a moderator', boardMemberRecord({ role: 'MODERATOR' }), 'user'],
    ['an admin', null, 'admin'],
  ])('leaves %s as they are', async (_who, member, role) => {
    stored(member, role);

    await BoardStandingService.makeSuperUser(moderator, MESSAGE_ID, NOW);

    expect([members.allowAttachingExempt.mock.calls, members.setAttachExempt.mock.calls]).toEqual([
      [],
      [],
    ]);
  });

  it('refuses a member removed from the board', async () => {
    stored(boardMemberRecord({ removedAt: AT }));

    await expect(
      boardRefusalOf(BoardStandingService.makeSuperUser(moderator, MESSAGE_ID, NOW))
    ).resolves.toEqual(
      boardRuleRefusal(
        'That member was removed from the board. A moderator has to let them back first.'
      )
    );
    expect(members.setAttachExempt).not.toHaveBeenCalled();
  });

  it('refuses a suspended account', async () => {
    vi.mocked(UserRepository.findById).mockResolvedValueOnce({
      id: USER_ID,
      role: 'user',
      banned: true,
    } as never);

    await expect(
      boardRefusalOf(BoardStandingService.makeSuperUser(moderator, MESSAGE_ID, NOW))
    ).resolves.toEqual(
      boardRuleRefusal('That account is suspended, so it cannot be made a super user.')
    );
    expect(members.allowAttachingExempt).not.toHaveBeenCalled();
  });

  it.each([
    ['that is gone', null, [boardPictureRecord('p1')]],
    [
      'still held',
      boardMessageRecord('m1', { authorId: USER_ID, status: 'HELD' }),
      [boardPictureRecord('p1')],
    ],
    ['with no picture, video or audio', boardMessageRecord('m1', { authorId: USER_ID }), []],
  ])('refuses the author of a message %s', async (_what, message, pictures) => {
    findMessage.mockResolvedValue(message);
    findPictures.mockResolvedValue(pictures);

    await expect(
      boardRefusalOf(BoardStandingService.makeSuperUser(moderator, MESSAGE_ID, NOW))
    ).resolves.toMatchObject({ code: 'NOT_FOUND' });
    // Refused for the message, before anyone is looked up.
    expect(UserRepository.findById).not.toHaveBeenCalled();
  });

  it('refuses an author whose account is gone', async () => {
    vi.mocked(UserRepository.findById).mockResolvedValueOnce(null);

    await expect(
      boardRefusalOf(BoardStandingService.makeSuperUser(moderator, MESSAGE_ID, NOW))
    ).resolves.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('refuses a member who is not a moderator', async () => {
    await expect(
      BoardStandingService.makeSuperUser(BOARD_MEMBER_VIEWER, MESSAGE_ID, NOW)
    ).rejects.toBeInstanceOf(BoardForbiddenError);
    expect(UserRepository.findById).not.toHaveBeenCalled();
  });
});
