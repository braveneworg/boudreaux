/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { boardRefusalOf, boardRuleRefusal } from '@/test-utils/board-record-fixtures';

import { requireNewModerator } from './board-new-moderator';
import { requireBoardUserBy } from './board-user-lookup';

vi.mock('server-only', () => ({}));
vi.mock('./board-user-lookup', () => ({ requireBoardUserBy: vi.fn() }));

const KEY = { email: 'fan@example.com' };
const fan = { id: 'a'.repeat(24), username: 'fan', role: 'user', banned: false };
const named = vi.mocked(requireBoardUserBy);

describe('requireNewModerator', () => {
  it('answers the user the key names, with the username they are listed under', async () => {
    named.mockResolvedValueOnce({ user: fan, member: null });

    await expect(requireNewModerator(KEY)).resolves.toEqual({
      user: fan,
      member: null,
      username: 'fan',
    });
    expect(named.mock.calls).toEqual([[KEY]]);
  });

  it.each([
    [
      'a user with no username',
      { username: null },
      'That user has no username yet. Ask them to choose one first.',
    ],
    [
      'a suspended account',
      { banned: true },
      'That account is suspended, so it cannot be made a moderator.',
    ],
  ])('refuses %s', async (_name, over, message) => {
    named.mockResolvedValueOnce({ user: { ...fan, ...over }, member: null });

    await expect(boardRefusalOf(requireNewModerator(KEY))).resolves.toEqual(
      boardRuleRefusal(message)
    );
  });
});
