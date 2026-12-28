/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { BoardMemberRepository } from '@/lib/repositories/board-member-repository';
import { UserRepository } from '@/lib/repositories/user-repository';
import {
  boardMemberRecord,
  boardRefusalOf,
  boardRuleRefusal,
} from '@/test-utils/board-record-fixtures';

import { requireBoardUser, requireBoardUserBy, storedBoardStandingOf } from './board-user-lookup';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/repositories/board-member-repository', () => ({
  BoardMemberRepository: { findByUserId: vi.fn() },
}));
vi.mock('@/lib/repositories/user-repository', () => ({
  UserRepository: { findById: vi.fn(), findRolesByEmail: vi.fn(), findRoleByUsername: vi.fn() },
}));

const USER_ID = 'a'.repeat(24);
const AT = new Date('2026-12-10T00:00:00.000Z');

const findUser = vi.mocked(UserRepository.findById);
const findNamed = vi.mocked(UserRepository.findRoleByUsername);
const findByEmail = vi.mocked(UserRepository.findRolesByEmail);
const findMember = vi.mocked(BoardMemberRepository.findByUserId);

describe('storedBoardStandingOf', () => {
  it.each([
    ['their member row', 'user', boardMemberRecord({ attachAllowedAt: AT }), 'attaching'],
    ['their account’s site role', 'admin', null, 'admin'],
  ] as const)('answers a stored user’s standing from %s', async (_what, role, member, standing) => {
    // Safe: standing reads the role of a user, and nothing else of them.
    findUser.mockResolvedValueOnce({ id: USER_ID, role } as never);
    findMember.mockResolvedValueOnce(member);

    await expect(storedBoardStandingOf(USER_ID)).resolves.toBe(standing);
    expect([findUser.mock.calls, findMember.mock.calls]).toEqual([[[USER_ID]], [[USER_ID]]]);
  });

  it('answers none for an account that is no longer stored, and reads no row for it', async () => {
    findUser.mockResolvedValueOnce(null);

    await expect(storedBoardStandingOf(USER_ID)).resolves.toBeNull();
    expect([findUser.mock.calls, findMember.mock.calls]).toEqual([[[USER_ID]], []]);
  });
});

describe('requireBoardUser', () => {
  const fan = { id: USER_ID, username: 'fan', role: 'user', banned: false };

  it('answers the user a username names, with their member row', async () => {
    const member = boardMemberRecord({ role: 'MODERATOR' });
    findNamed.mockResolvedValueOnce(fan);
    findMember.mockResolvedValueOnce(member);

    await expect(requireBoardUser('fan')).resolves.toEqual({ user: fan, member });
    expect([findNamed.mock.calls, findMember.mock.calls]).toEqual([[['fan']], [[USER_ID]]]);
  });

  it('refuses a username nobody has, in words for whoever typed it', async () => {
    findNamed.mockResolvedValueOnce(null);

    await expect(boardRefusalOf(requireBoardUser('ghost'))).resolves.toEqual(
      boardRuleRefusal('No user has that username.', 'NOT_FOUND')
    );
    expect(findMember).not.toHaveBeenCalled();
  });
});

describe('requireBoardUserBy', () => {
  const fan = { id: USER_ID, username: null, role: 'user', banned: false };

  it('answers the user an email names, with their member row', async () => {
    findByEmail.mockResolvedValueOnce([fan]);
    findMember.mockResolvedValueOnce(null);

    await expect(requireBoardUserBy({ email: 'fan@example.com' })).resolves.toEqual({
      user: fan,
      member: null,
    });
    expect([findByEmail.mock.calls, findNamed.mock.calls, findMember.mock.calls]).toEqual([
      [['fan@example.com']],
      [],
      [[USER_ID]],
    ]);
  });

  it('answers the user a username names, and asks for no email', async () => {
    findNamed.mockResolvedValueOnce(fan);
    findMember.mockResolvedValueOnce(null);

    await expect(requireBoardUserBy({ username: 'fan' })).resolves.toEqual({
      user: fan,
      member: null,
    });
    expect([findByEmail.mock.calls, findNamed.mock.calls]).toEqual([[], [['fan']]]);
  });

  it('refuses an email nobody has, in words for whoever typed it', async () => {
    findByEmail.mockResolvedValueOnce([]);

    await expect(
      boardRefusalOf(requireBoardUserBy({ email: 'ghost@example.com' }))
    ).resolves.toEqual(boardRuleRefusal('No user has that email.', 'NOT_FOUND'));
    expect(findMember).not.toHaveBeenCalled();
  });

  it('refuses an email two accounts have in different capitals, and picks neither', async () => {
    findByEmail.mockResolvedValueOnce([fan, { ...fan, id: 'b'.repeat(24) }]);

    await expect(boardRefusalOf(requireBoardUserBy({ email: 'fan@example.com' }))).resolves.toEqual(
      boardRuleRefusal('More than one account has that email. Name the user by their username.')
    );
    expect(findMember).not.toHaveBeenCalled();
  });
});
