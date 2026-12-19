/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { boardMessageViewSchema } from './board-wire-schema';

const message = {
  id: 'm1',
  topicId: 't1',
  parentId: null,
  author: { id: 'u1', username: 'ann', avatarHash: 'f'.repeat(64) },
  hidden: false,
  bodyHtml: '<p>hi</p>',
  status: 'APPROVED',
  hasLink: false,
  upCount: 1,
  downCount: 0,
  myVote: 1,
  replyCount: 0,
  createdAt: '2026-12-17T15:33:00.000Z',
};

describe('boardMessageViewSchema', () => {
  it.each([1, -1, 0])('takes a message whose reader voted %i', (myVote) => {
    expect(boardMessageViewSchema.parse({ ...message, myVote })).toEqual({ ...message, myVote });
  });

  it.each([2, -2, 0.5])('refuses a vote of %d: a reader holds one vote, up or down', (myVote) => {
    expect(boardMessageViewSchema.safeParse({ ...message, myVote }).success).toBe(false);
  });

  it('refuses a message with a status the board does not have', () => {
    expect(boardMessageViewSchema.safeParse({ ...message, status: 'PENDING' }).success).toBe(false);
  });

  it('takes a hidden message, which has no author', () => {
    const hidden = { ...message, author: null, hidden: true, bodyHtml: '' };

    expect(boardMessageViewSchema.parse(hidden)).toEqual(hidden);
  });
});
