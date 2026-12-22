/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import {
  boardMessageFilter,
  boardMessagesBefore,
  boardMessagesVisibleTo,
  boardThreadStartersFor,
  canSeeBoardMessage,
} from './board-message-filter';

describe('boardMessageFilter', () => {
  it('public is approved and not hidden', () => {
    expect(boardMessageFilter.public).toEqual({ status: 'APPROVED', hiddenAt: null });
  });

  it('held is awaiting approval and not hidden', () => {
    expect(boardMessageFilter.held).toEqual({ status: 'HELD', hiddenAt: null });
  });
});

describe('boardMessagesVisibleTo', () => {
  const own = {
    authorId: 'user-1',
    status: { $in: ['HELD', 'REMOVED'] },
    hiddenAt: null,
  };

  it('shows a guest the public messages alone', () => {
    expect(boardMessagesVisibleTo(null)).toEqual(boardMessageFilter.public);
  });

  it('shows a member the public messages and their own held and removed ones', () => {
    expect(boardMessagesVisibleTo({ id: 'user-1', isModerator: false })).toEqual({
      $or: [boardMessageFilter.public, own],
    });
  });

  it('shows a moderator every held message too', () => {
    expect(boardMessagesVisibleTo({ id: 'user-1', isModerator: true })).toEqual({
      $or: [boardMessageFilter.public, own, boardMessageFilter.held],
    });
  });
});

describe('canSeeBoardMessage', () => {
  const message = { authorId: 'author', status: 'APPROVED', hiddenAt: null } as const;
  const member = { id: 'reader', isModerator: false };
  const moderator = { id: 'reader', isModerator: true };
  const author = { id: 'author', isModerator: false };

  it('lets a guest see a public message', () => {
    expect(canSeeBoardMessage(message, null)).toBe(true);
  });

  it.each([
    ['a guest', null],
    ['another member', member],
    ['a moderator', moderator],
    ['its author', author],
  ])('hides a hidden message from %s', (_name, viewer) => {
    expect(canSeeBoardMessage({ ...message, hiddenAt: new Date(0) }, viewer)).toBe(false);
  });

  it.each([
    ['its author', author, true],
    ['a moderator', moderator, true],
    ['another member', member, false],
    ['a guest', null, false],
  ])('shows a held message to %s: %s', (_name, viewer, expected) => {
    expect(canSeeBoardMessage({ ...message, status: 'HELD' }, viewer)).toBe(expected);
  });

  it.each([
    ['its author', author, true],
    ['a moderator', moderator, false],
    ['another member', member, false],
    ['a guest', null, false],
  ])('shows a removed message to %s: %s', (_name, viewer, expected) => {
    expect(canSeeBoardMessage({ ...message, status: 'REMOVED' }, viewer)).toBe(expected);
  });
});

describe('boardMessagesBefore', () => {
  it('is every older message, and of the same instant every one with a smaller id', () => {
    const at = '2026-12-01T10:00:00.000Z';

    expect(boardMessagesBefore({ at, id: 'abc' })).toEqual({
      $or: [{ createdAt: { $lt: new Date(at) } }, { createdAt: new Date(at), _id: { $lt: 'abc' } }],
    });
  });
});

describe('boardThreadStartersFor', () => {
  it('is a message under no other that the reader may see, or that has public replies', () => {
    const reader = { id: 'user-1', isModerator: false };

    expect(boardThreadStartersFor(reader)).toEqual({
      parentId: null,
      $or: [boardMessagesVisibleTo(reader), { replyCount: { $gt: 0 } }],
    });
  });
});
