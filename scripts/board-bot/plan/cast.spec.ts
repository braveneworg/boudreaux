/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { usernameRefusalKind } from '@/lib/language-filter/language-filter';
import { username } from '@/lib/validation/primitives';

import { BOTS, BOT_ADDRESS_ENDING, botsWith } from './cast';

describe('the bots', () => {
  it('are 44: an admin, three moderators, four super users and 36 members', () => {
    expect([
      BOTS.length,
      botsWith('admin').length,
      botsWith('moderator').length,
      botsWith('super').length,
      botsWith('member').length,
    ]).toEqual([44, 1, 3, 4, 36]);
  });

  it('each say they are a bot at the end of their username', () => {
    expect(BOTS.filter((bot) => !bot.username.endsWith('-bot'))).toEqual([]);
  });

  it('each have a username of their own that the site accepts', () => {
    const names = BOTS.map((bot) => bot.username);

    expect(new Set(names).size).toBe(44);
    expect(names.filter((name) => !username.safeParse(name).success)).toEqual([]);
    expect(names.filter((name) => usernameRefusalKind(name) !== null)).toEqual([]);
  });

  it('have addresses that no mail can reach', () => {
    expect(BOT_ADDRESS_ENDING).toBe('@board-bot.invalid');
    expect(BOTS.filter((bot) => bot.email !== `${bot.username}@board-bot.invalid`)).toEqual([]);
  });
});
