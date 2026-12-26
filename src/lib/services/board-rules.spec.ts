/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type { BoardViewer } from '@/lib/types/domain/board';
import { BOARD_MEMBER_VIEWER } from '@/test-utils/board-record-fixtures';

import { isBoardMessageHeld } from './board-rules';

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
