/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type { BoardViewer } from '@/lib/types/domain/board';

import { boardTakePartBar, boardTakePartRefusal } from './board-take-part';

const member: BoardViewer = {
  id: 'u1',
  username: 'ann',
  isAdmin: false,
  isModerator: false,
  isRemoved: false,
  attaches: 'never',
};

describe('boardTakePartRefusal', () => {
  it('refuses nobody who is signed in, named and on the board', () => {
    expect(boardTakePartRefusal(member)).toBeNull();
  });

  it('sends a guest to sign in, and back to the board after', () => {
    expect(boardTakePartRefusal(null)).toEqual({
      message: 'Sign in to take part on the board.',
      href: '/signin?callbackUrl=%2Fcommunity',
      linkLabel: 'Sign in',
    });
  });

  it('sends a member with no username to their profile', () => {
    expect(boardTakePartRefusal({ ...member, username: null })).toEqual({
      message: 'Choose a username on your profile to take part.',
      href: '/profile',
      linkLabel: 'Open your profile',
    });
  });

  it('tells a removed member so, with nowhere to send them', () => {
    expect(boardTakePartRefusal({ ...member, isRemoved: true })).toEqual({
      message: 'You were removed from the message board. You can still read it.',
    });
  });

  it('tells a removed member so before asking them for a username', () => {
    expect(boardTakePartRefusal({ ...member, username: null, isRemoved: true })?.message).toBe(
      'You were removed from the message board. You can still read it.'
    );
  });
});

describe('boardTakePartBar', () => {
  it.each([
    ['nothing bars a member who is named and on the board', {}, null],
    ['a removal bars a removed member', { isRemoved: true }, 'removed'],
    ['no username bars a member who has not chosen one', { username: null }, 'nameless'],
    [
      'a removal bars a removed member before their missing username does',
      { isRemoved: true, username: null },
      'removed',
    ],
  ])('%s', (_what, over, bar) => {
    expect(boardTakePartBar({ ...member, ...over })).toBe(bar);
  });
});
