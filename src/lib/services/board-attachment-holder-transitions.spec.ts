/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { BoardAttachmentRepository } from '@/lib/repositories/board-attachment-repository';
import { BoardMemberRepository } from '@/lib/repositories/board-member-repository';
import { BoardModerationRepository } from '@/lib/repositories/board-moderation-repository';
import { UserRepository } from '@/lib/repositories/user-repository';
import type { BoardViewer } from '@/lib/types/domain/board';
import type { BoardMemberRecord } from '@/lib/types/domain/board-records';
import {
  BOARD_MEMBER_VIEWER,
  boardAttachmentRecord,
  boardMemberRecord,
} from '@/test-utils/board-record-fixtures';

import { BoardStandingService } from './board-standing-service';

// Each change that can leave a member unable to attach, made through the
// module that makes it, over the real draft module: only the repositories
// and the file store are stood in for. The draft module's own rule for who
// can still attach is in `board-attachment-service-holder.spec.ts`.

vi.mock('server-only', () => ({}));
vi.mock('@/lib/utils/logger', () => ({
  loggers: { board: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() } },
}));
vi.mock('@/lib/repositories/board-picture-repository', () => ({
  // No message here holds a picture; those that do are in `board-picture-files.spec.ts`.
  BoardPictureRepository: {
    findByMessageIds: vi.fn(async () => []),
    findApprovedByAuthor: vi.fn(async () => []),
  },
}));
vi.mock('@/lib/repositories/board-attachment-repository', () => ({
  BoardAttachmentRepository: {
    findDraftOf: vi.fn(async () => null),
    removeDraft: vi.fn(async () => true),
    findApprovedByAuthor: vi.fn(async () => []),
  },
}));
vi.mock('@/lib/repositories/board-member-repository', () => ({
  BoardMemberRepository: { findByUserId: vi.fn(), disallowAttaching: vi.fn(), setRole: vi.fn() },
}));
vi.mock('@/lib/repositories/board-message-repository', () => ({
  BoardMessageRepository: {},
}));
vi.mock('@/lib/repositories/board-moderation-repository', () => ({
  BoardModerationRepository: { removeMember: vi.fn() },
}));
vi.mock('@/lib/repositories/user-repository', () => ({
  UserRepository: { findRoleByUsername: vi.fn(), findById: vi.fn() },
}));
vi.mock('@/lib/services/submission-attachment-store', () => ({
  attachmentStore: {
    deletePrivate: vi.fn(async () => undefined),
    unpublish: vi.fn(async () => undefined),
  },
}));

const USER_ID = 'a'.repeat(24);
const AT = new Date('2026-12-10T00:00:00.000Z');

const MODERATOR: BoardViewer = { ...BOARD_MEMBER_VIEWER, isModerator: true, attaches: 'freely' };
const user = { id: USER_ID, username: 'fan', role: 'user', banned: false };
const allowed = { attachAllowedAt: AT, attachAllowedBy: 'u9' };

const { findDraftOf, removeDraft } = vi.mocked(BoardAttachmentRepository);
const members = vi.mocked(BoardMemberRepository);

/**
 * Stand in for a member who holds a draft: their row as the request finds
 * it, and as it is stored once the change is written. The request names
 * them by username or by id; the draft module then reads them by id.
 */
const holdsDraft = (
  { before, after }: { before: BoardMemberRecord; after: BoardMemberRecord },
  namedBy: 'username' | 'id'
): void => {
  const findById = vi.mocked(UserRepository.findById);
  if (namedBy === 'username') {
    vi.mocked(UserRepository.findRoleByUsername).mockResolvedValueOnce(user);
  } else {
    // Safe: the services read the id, the username and the role of a user.
    findById.mockResolvedValueOnce(user as never);
  }
  findById.mockResolvedValueOnce(user as never);
  members.findByUserId.mockResolvedValueOnce(before).mockResolvedValueOnce(after);
  findDraftOf.mockResolvedValueOnce(boardAttachmentRecord({ id: 'd1', authorId: USER_ID }));
};

/** The order a mock was first called in, to compare with another's. */
const calledAt = (mock: { mock: { invocationCallOrder: number[] } }): number =>
  mock.mock.invocationCallOrder[0] ?? Number.NaN;

const LEAVE_TAKEN_BACK = {
  change: 'their leave to attach is taken back',
  before: boardMemberRecord(allowed),
  after: boardMemberRecord(),
  namedBy: 'username' as const,
  make: () => BoardStandingService.disallowAttaching(MODERATOR, 'fan'),
  write: members.disallowAttaching,
};
const REMOVED = {
  change: 'they are removed from the board',
  before: boardMemberRecord(allowed),
  after: boardMemberRecord({ ...allowed, removedAt: AT }),
  namedBy: 'id' as const,
  make: () => BoardStandingService.removeMember(MODERATOR, USER_ID, AT),
  write: vi.mocked(BoardModerationRepository.removeMember),
};
const DEMOTED = {
  change: 'they are returned from moderator to a plain member',
  before: boardMemberRecord({ role: 'MODERATOR' }),
  after: boardMemberRecord({ role: 'MEMBER' }),
  namedBy: 'username' as const,
  make: () => BoardStandingService.removeModerator('fan'),
  write: members.setRole,
};

describe('a change that leaves a member unable to attach', () => {
  it.each([LEAVE_TAKEN_BACK, REMOVED, DEMOTED])(
    'discards the draft they hold, once $change',
    async ({ make, write, namedBy, ...rows }) => {
      holdsDraft(rows, namedBy);

      await make();

      expect([findDraftOf.mock.calls, removeDraft.mock.calls]).toEqual([[[USER_ID]], [['d1']]]);
      expect(calledAt(write)).toBeLessThan(calledAt(findDraftOf));
    }
  );
});

describe('a change that leaves a member still able to attach', () => {
  it.each([
    {
      ...LEAVE_TAKEN_BACK,
      who: 'a board moderator',
      before: boardMemberRecord({ role: 'MODERATOR', ...allowed }),
      after: boardMemberRecord({ role: 'MODERATOR' }),
    },
    {
      ...DEMOTED,
      who: 'a member a moderator had let attach',
      before: boardMemberRecord({ role: 'MODERATOR', ...allowed }),
      after: boardMemberRecord({ role: 'MEMBER', ...allowed }),
    },
  ])('keeps the draft of $who, once $change', async ({ make, write, namedBy, ...rows }) => {
    holdsDraft(rows, namedBy);

    await make();

    expect([write.mock.calls.length, removeDraft.mock.calls]).toEqual([1, []]);
  });
});
