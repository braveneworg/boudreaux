/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** What a bot does on the board. A super user attaches files that wait for nobody. */
export type BotRole = 'admin' | 'moderator' | 'super' | 'member';

export interface Bot {
  username: string;
  email: string;
  role: BotRole;
}

/**
 * How a bot's address ends, and how a bot is told from a member: `.invalid`
 * is kept for addresses that lead nowhere (RFC 2606), so no person can sign
 * up with one, and no mail to one can arrive.
 */
export const BOT_ADDRESS_ENDING = '@board-bot.invalid';

const NAMES = new Map<BotRole, readonly string[]>([
  ['admin', ['label-desk']],
  ['moderator', ['house-lights', 'sound-check', 'stage-left']],
  ['super', ['film-crew', 'tape-op', 'poster-press', 'night-editor']],
  [
    'member',
    [
      'side-b',
      'crate-dust',
      'run-out-groove',
      'dollar-bin',
      'liner-notes',
      'inner-sleeve',
      'hidden-track',
      'lock-groove',
      'test-pressing',
      'tape-hiss',
      'slow-fader',
      'mono-mix',
      'ghost-note',
      'off-beat',
      'seven-eight',
      'late-snare',
      'low-end',
      'room-tone',
      'spare-verse',
      'half-chorus',
      'second-verse',
      'front-row',
      'back-row',
      'merch-table',
      'van-window',
      'load-in',
      'ear-plugs',
      'kitchen-gig',
      'porch-singer',
      'gate-fold',
      'paper-flyer',
      'long-stapler',
      'red-light',
      'two-am-radio',
      'elm-city',
      'last-train',
    ],
  ],
]);

const botNamed = (name: string, role: BotRole): Bot => {
  const username = `${name}-bot`;
  return { username, email: `${username}${BOT_ADDRESS_ENDING}`, role };
};

export const botsWith = (role: BotRole): Bot[] =>
  (NAMES.get(role) ?? []).map((name) => botNamed(name, role));

/** The 44 bots, one for each category. */
export const BOTS: readonly Bot[] = [
  ...botsWith('admin'),
  ...botsWith('moderator'),
  ...botsWith('super'),
  ...botsWith('member'),
];
