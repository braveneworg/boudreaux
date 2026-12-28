/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { BoardMemberRepository } from '@/lib/repositories/board-member-repository';
import { SmsBlastRepository } from '@/lib/repositories/sms-blast-repository';
import type { BoardViewer } from '@/lib/types/domain/board';
import { BOARD_MEMBER_VIEWER, boardMemberRecord } from '@/test-utils/board-record-fixtures';

import { BoardAnnouncementService } from './board-announcement-service';
import { BoardMemberService } from './board-member-service';
import { BoardForbiddenError } from './board-rules';

vi.mock('server-only', () => ({}));
// The changes to who moderates and who is removed are
// `BoardStandingService`'s, with specs of their own.
vi.mock('@/lib/repositories/board-member-repository', () => ({
  BoardMemberRepository: {
    findByUserId: vi.fn(),
    findModeratorsAndRemoved: vi.fn(),
    markAnnouncementsRead: vi.fn(),
  },
}));
vi.mock('@/lib/repositories/sms-blast-repository', () => ({
  SmsBlastRepository: { findRecent: vi.fn() },
}));

const USER_ID = 'a'.repeat(24);
const AT = new Date('2026-12-10T00:00:00.000Z');

describe('BoardMemberService.list', () => {
  it('lists the moderators and the removed members, without their email', async () => {
    vi.mocked(BoardMemberRepository.findModeratorsAndRemoved).mockResolvedValueOnce([
      { ...boardMemberRecord({ role: 'MODERATOR' }), user: { username: 'fan' } },
      { ...boardMemberRecord({ removedAt: AT }), user: { username: null } },
    ]);

    await expect(BoardMemberService.list()).resolves.toEqual([
      { userId: USER_ID, username: 'fan', role: 'MODERATOR', removedAt: null },
      { userId: USER_ID, username: null, role: 'MEMBER', removedAt: '2026-12-10T00:00:00.000Z' },
    ]);
  });
});

describe('BoardMemberService.listRemoved', () => {
  const moderator: BoardViewer = { ...BOARD_MEMBER_VIEWER, isModerator: true };

  it('lists a moderator the removed members alone, without their email', async () => {
    vi.mocked(BoardMemberRepository.findModeratorsAndRemoved).mockResolvedValueOnce([
      { ...boardMemberRecord({ removedAt: AT }), user: { username: 'rowdy' } },
      { ...boardMemberRecord({ role: 'MODERATOR' }), user: { username: 'fan' } },
    ]);

    await expect(BoardMemberService.listRemoved(moderator)).resolves.toEqual([
      { userId: USER_ID, username: 'rowdy', role: 'MEMBER', removedAt: '2026-12-10T00:00:00.000Z' },
    ]);
  });

  it('refuses a member who is not a moderator, and reads nothing', async () => {
    await expect(BoardMemberService.listRemoved(BOARD_MEMBER_VIEWER)).rejects.toBeInstanceOf(
      BoardForbiddenError
    );
    expect(BoardMemberRepository.findModeratorsAndRemoved).not.toHaveBeenCalled();
  });
});

describe('BoardAnnouncementService', () => {
  const viewer: BoardViewer = {
    id: USER_ID,
    username: 'fan',
    isAdmin: false,
    isModerator: false,
    isRemoved: false,
    attaches: 'never',
  };
  const blast = (id: string, createdAt: Date) => ({
    id,
    message: `Doors at 8.\n\nOpt out: https://example.com/profile`,
    sentById: 'admin-id',
    sentByEmail: 'admin@example.com',
    recipientCount: 10,
    sentCount: 9,
    failedCount: 1,
    createdAt,
  });

  it('lists what was sent, without the opt-out line or who sent it', async () => {
    vi.mocked(BoardMemberRepository.findByUserId).mockResolvedValueOnce(
      boardMemberRecord({ announcementsReadAt: AT })
    );
    vi.mocked(SmsBlastRepository.findRecent).mockResolvedValueOnce([
      blast('b2', new Date('2026-12-11T00:00:00.000Z')),
      blast('b1', new Date('2026-12-09T00:00:00.000Z')),
    ]);

    await expect(BoardAnnouncementService.list(viewer)).resolves.toEqual([
      { id: 'b2', message: 'Doors at 8.', sentAt: '2026-12-11T00:00:00.000Z', unread: true },
      { id: 'b1', message: 'Doors at 8.', sentAt: '2026-12-09T00:00:00.000Z', unread: false },
    ]);
    expect(vi.mocked(SmsBlastRepository.findRecent).mock.calls).toEqual([[30]]);
  });

  it('marks every one unread for a member who never opened them', async () => {
    vi.mocked(BoardMemberRepository.findByUserId).mockResolvedValueOnce(null);
    vi.mocked(SmsBlastRepository.findRecent).mockResolvedValueOnce([blast('b1', AT)]);

    await expect(BoardAnnouncementService.list(viewer)).resolves.toMatchObject([{ unread: true }]);
  });

  it('records the moment a member opened them', async () => {
    await BoardAnnouncementService.markRead(viewer, AT);

    expect(vi.mocked(BoardMemberRepository.markAnnouncementsRead).mock.calls).toEqual([
      [USER_ID, AT],
    ]);
  });
});
