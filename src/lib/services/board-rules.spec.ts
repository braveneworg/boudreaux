/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type { BoardViewer } from '@/lib/types/domain/board';
import { BOARD_MEMBER_VIEWER } from '@/test-utils/board-record-fixtures';

import {
  assertCanTakePart,
  assertModerator,
  BoardForbiddenError,
  BoardRuleError,
  isBoardMessageHeld,
} from './board-rules';

const viewer = (over: Partial<BoardViewer> = {}): BoardViewer => ({
  ...BOARD_MEMBER_VIEWER,
  ...over,
});

describe('isBoardMessageHeld', () => {
  const member: BoardViewer = { ...BOARD_MEMBER_VIEWER, attaches: 'held' };
  const exempt: BoardViewer = { ...member, attaches: 'freely' };
  const moderator: BoardViewer = { ...exempt, isModerator: true };

  it.each([
    ['a member’s message with neither a link nor an attachment', member, [false, false], false],
    ['a member’s message with a link', member, [true, false], true],
    ['a moderator’s message with a link', moderator, [true, false], false],
    ['an attachment from a member whose attachments are held', member, [false, true], true],
    ['a picture from a member no moderator let attach', BOARD_MEMBER_VIEWER, [false, true], true],
    ['media from a super user', exempt, [false, true], false],
    ['an exempt member’s attachment with a link beside it', exempt, [true, true], true],
    ['a moderator’s attachment with a link beside it', moderator, [true, true], false],
  ] as const)('answers for %s', (_what, viewer, [hasLink, hasAttachment], isHeld) => {
    expect(isBoardMessageHeld(viewer, hasLink, hasAttachment)).toBe(isHeld);
  });
});

describe('assertCanTakePart', () => {
  it('lets a member with a username take part', () => {
    expect(() => assertCanTakePart(viewer())).not.toThrow();
  });

  it('refuses a removed member in words they can read', () => {
    expect(() => assertCanTakePart(viewer({ isRemoved: true }))).toThrow(
      new BoardRuleError(
        'INVALID_INPUT',
        'You were removed from the message board. You can still read it.'
      )
    );
  });

  it('asks a nameless member to choose a username first', () => {
    expect(() => assertCanTakePart(viewer({ username: null }))).toThrow(
      new BoardRuleError('INVALID_INPUT', 'Choose a username on your profile before you post.')
    );
  });

  it('tells a removed member so before asking them for a username', () => {
    expect(() => assertCanTakePart(viewer({ isRemoved: true, username: null }))).toThrow(
      new BoardRuleError(
        'INVALID_INPUT',
        'You were removed from the message board. You can still read it.'
      )
    );
  });
});

describe('assertModerator', () => {
  it('lets a moderator through', () => {
    expect(() => assertModerator(viewer({ isModerator: true }))).not.toThrow();
  });

  it('refuses anyone else', () => {
    expect(() => assertModerator(viewer())).toThrow(BoardForbiddenError);
  });
});
