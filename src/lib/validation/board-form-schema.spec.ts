/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { boardLinkFormSchema, boardUsernameFormSchema } from './board-form-schema';

const messageOf = (result: { success: boolean; error?: { issues: { message: string }[] } }) =>
  result.error?.issues[0]?.message;

describe('boardUsernameFormSchema', () => {
  it('reads a username pasted with its @ and the space around it', () => {
    expect(boardUsernameFormSchema.parse({ username: '  @tape-hiss_9 ' })).toEqual({
      username: 'tape-hiss_9',
    });
  });

  it.each([
    ['nothing', ''],
    ['an @ alone', ' @ '],
  ])('asks for a username when it is given %s', (_name, username) => {
    expect(messageOf(boardUsernameFormSchema.safeParse({ username }))).toBe('Enter a username.');
  });

  it('says a username has at least two characters', () => {
    expect(messageOf(boardUsernameFormSchema.safeParse({ username: 'a' }))).toBe(
      'A username has at least two characters.'
    );
  });

  it('refuses what no username can hold, in the site’s own words', () => {
    expect(messageOf(boardUsernameFormSchema.safeParse({ username: 'tape hiss' }))).toBe(
      'Invalid username. You can only use letters, numbers, underscores, and dashes.'
    );
  });
});

describe('boardLinkFormSchema', () => {
  it('reads a full https address, without the space around it', () => {
    expect(boardLinkFormSchema.parse({ url: ' https://example.com/zine ' })).toEqual({
      url: 'https://example.com/zine',
    });
  });

  it.each([
    ['nothing', ''],
    ['an http address', 'http://example.com'],
    ['an address with no scheme', 'example.com'],
    ['a script', 'javascript:alert(1)'],
  ])('refuses %s, and says what to enter', (_name, url) => {
    expect(messageOf(boardLinkFormSchema.safeParse({ url }))).toBe(
      'Enter a full address that starts with https://'
    );
  });
});
