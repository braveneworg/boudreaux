/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { BoardMemberRepository } from '@/lib/repositories/board-member-repository';
import type { BoardViewer } from '@/lib/types/domain/board';
import { BOARD_MEMBER_VIEWER, boardMemberRecord } from '@/test-utils/board-record-fixtures';

import { BoardAttachingService } from './board-attaching-service';
import { BoardForbiddenError } from './board-rules';

vi.mock('server-only', () => ({}));
// The changes to who can attach are `BoardStandingService`'s, with a spec
// of their own.
vi.mock('@/lib/repositories/board-member-repository', () => ({
  BoardMemberRepository: { findAllowedToAttach: vi.fn() },
}));

const USER_ID = 'a'.repeat(24);
const AT = new Date('2026-12-10T00:00:00.000Z');

const MODERATOR: BoardViewer = { ...BOARD_MEMBER_VIEWER, isModerator: true, attaches: 'freely' };

const allowed = boardMemberRecord({ attachAllowedAt: AT, attachAllowedBy: 'u9' });

describe('BoardAttachingService.list', () => {
  it('lists the members who may attach, saying who is exempt, without their email', async () => {
    vi.mocked(BoardMemberRepository.findAllowedToAttach).mockResolvedValueOnce([
      { ...allowed, user: { username: 'fan', role: 'user' } },
      { ...allowed, attachExemptAt: AT, user: { username: null, role: null } },
    ]);

    await expect(BoardAttachingService.list(MODERATOR)).resolves.toEqual([
      { userId: USER_ID, username: 'fan', exempt: false },
      { userId: USER_ID, username: null, exempt: true },
    ]);
  });

  it.each([
    ['was made a moderator since', { role: 'MODERATOR' as const }, 'user'],
    ['was removed from the board since', { removedAt: AT }, 'user'],
    ['is an admin now', {}, 'admin'],
  ])('leaves out a member who %s, whose leave decides nothing', async (_what, member, role) => {
    vi.mocked(BoardMemberRepository.findAllowedToAttach).mockResolvedValueOnce([
      { ...allowed, ...member, user: { username: 'fan', role } },
    ]);

    await expect(BoardAttachingService.list(MODERATOR)).resolves.toEqual([]);
  });

  it('refuses a member who is not a moderator', async () => {
    await expect(BoardAttachingService.list(BOARD_MEMBER_VIEWER)).rejects.toBeInstanceOf(
      BoardForbiddenError
    );
    expect(BoardMemberRepository.findAllowedToAttach).not.toHaveBeenCalled();
  });
});
