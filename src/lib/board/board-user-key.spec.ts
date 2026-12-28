/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { boardUserKeyOf, isBoardUserEmail } from './board-user-key';

describe('isBoardUserEmail', () => {
  it.each([
    ['an email', 'fan@example.com', true],
    ['a username', 'tape-hiss_9', false],
    ['text with an @ that is no email', 'fan@', true],
  ])('reads %s by its @', (_name, typed, expected) => {
    expect(isBoardUserEmail(typed)).toBe(expected);
  });
});

describe('boardUserKeyOf', () => {
  it('names a user by their email, in the lower case an account stores it in', () => {
    expect(boardUserKeyOf('Fan@Example.COM')).toEqual({ email: 'fan@example.com' });
  });

  it('names a user by their username, as it was typed', () => {
    expect(boardUserKeyOf('Tape-Hiss_9')).toEqual({ username: 'Tape-Hiss_9' });
  });
});
