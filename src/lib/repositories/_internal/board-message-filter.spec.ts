/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import {
  boardMessageFilter,
  boardMessagesBefore,
  boardMessagesVisibleTo,
  boardThreadStartersFor,
} from './board-message-filter';

const IN_PLACE = { hiddenAt: null, threadArchivedAt: null, topicArchivedAt: null };
const NOT_HIDDEN = { ...IN_PLACE, archivedAt: null };

describe('boardMessageFilter', () => {
  it('public is approved, not hidden and not archived', () => {
    expect(boardMessageFilter.public).toEqual({ status: 'APPROVED', ...NOT_HIDDEN });
  });

  it('held is awaiting approval, not hidden and not archived', () => {
    expect(boardMessageFilter.held).toEqual({ status: 'HELD', ...NOT_HIDDEN });
  });

  it('listed is public and no topic’s description', () => {
    expect(boardMessageFilter.listed).toEqual({
      ...boardMessageFilter.public,
      isDescription: { $ne: true },
    });
  });
});

describe('boardMessagesVisibleTo', () => {
  const own = {
    authorId: 'user-1',
    ...IN_PLACE,
    $or: [{ status: { $in: ['HELD', 'REMOVED'] } }, { archivedAt: { $ne: null } }],
  };

  it('shows a guest the public messages alone', () => {
    expect(boardMessagesVisibleTo(null)).toEqual(boardMessageFilter.public);
  });

  it('shows a member the public messages and their own held, removed and archived ones', () => {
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

describe('boardMessagesBefore', () => {
  it('is every older message, and of the same instant every one with a smaller id', () => {
    const at = '2026-12-01T10:00:00.000Z';

    expect(boardMessagesBefore({ at, id: 'abc' })).toEqual({
      $or: [{ createdAt: { $lt: new Date(at) } }, { createdAt: new Date(at), _id: { $lt: 'abc' } }],
    });
  });
});

describe('boardThreadStartersFor', () => {
  it('is a message under no other, and no description, that the reader may see, or that has public replies and is not archived', () => {
    const reader = { id: 'user-1', isModerator: false };

    expect(boardThreadStartersFor(reader)).toEqual({
      parentId: null,
      isDescription: { $ne: true },
      $or: [
        boardMessagesVisibleTo(reader),
        {
          archivedAt: null,
          threadArchivedAt: null,
          topicArchivedAt: null,
          replyCount: { $gt: 0 },
        },
      ],
    });
  });
});
