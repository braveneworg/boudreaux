/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import {
  boardMessageWhere,
  boardMessagesBefore,
  boardMessagesVisibleTo,
  boardThreadStartersFor,
  boardTopicMatching,
  boardTopicWhere,
  canSeeBoardMessage,
} from './board-where';
import { containsText, isUnset } from './where-kit';

const NOT_HIDDEN = isUnset('hiddenAt');

describe('boardMessageWhere', () => {
  it('public is approved and not hidden', () => {
    expect(boardMessageWhere.public).toEqual({ status: 'APPROVED', AND: [NOT_HIDDEN] });
  });

  it('held is awaiting approval and not hidden', () => {
    expect(boardMessageWhere.held).toEqual({ status: 'HELD', AND: [NOT_HIDDEN] });
  });
});

describe('boardMessagesVisibleTo', () => {
  const own = {
    authorId: 'user-1',
    status: { in: ['HELD', 'REMOVED'] },
    AND: [NOT_HIDDEN],
  };

  it('shows a guest the public messages alone', () => {
    expect(boardMessagesVisibleTo(null)).toEqual(boardMessageWhere.public);
  });

  it('shows a member the public messages and their own held and removed ones', () => {
    expect(boardMessagesVisibleTo({ id: 'user-1', isModerator: false })).toEqual({
      OR: [boardMessageWhere.public, own],
    });
  });

  it('shows a moderator every held message too', () => {
    expect(boardMessagesVisibleTo({ id: 'user-1', isModerator: true })).toEqual({
      OR: [boardMessageWhere.public, own, boardMessageWhere.held],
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

describe('boardTopicWhere', () => {
  it('listed is a topic whose creator is on the board, or one others have posted in', () => {
    expect(boardTopicWhere.listed).toEqual({
      OR: [...isUnset('creatorRemovedAt').OR, { replyCount: { gt: 0 } }],
    });
  });
});

describe('boardTopicMatching', () => {
  // A creator removed from the board is not named on their topic, so their
  // username does not find it either.
  const byCreator = (text: string): object => ({
    creator: { is: { username: containsText(text) } },
    AND: [isUnset('creatorRemovedAt')],
  });

  it('reads the term against the title and the creator’s username as text', () => {
    expect(boardTopicMatching('.*(')).toEqual({
      OR: [{ title: containsText('.*(') }, byCreator('.*(')],
    });
  });

  it('also matches the tag the term names and the categories it is part of', () => {
    expect(boardTopicMatching('Rec')).toEqual({
      OR: [
        { title: containsText('Rec') },
        byCreator('Rec'),
        { tags: { has: 'rec' } },
        { category: { in: ['RECORDS'] } },
      ],
    });
  });

  it('drops the @ or # a term starts with', () => {
    expect(boardTopicMatching('  #vinyl ')).toEqual({
      OR: [{ title: containsText('vinyl') }, byCreator('vinyl'), { tags: { has: 'vinyl' } }],
    });
  });

  it('filters nothing for a term with no text', () => {
    expect(boardTopicMatching(' @ ')).toEqual({});
  });
});

describe('boardMessagesBefore', () => {
  it('is every older message, and of the same instant every one with a smaller id', () => {
    const at = '2026-12-01T10:00:00.000Z';

    expect(boardMessagesBefore({ at, id: 'abc' })).toEqual({
      OR: [{ createdAt: { lt: new Date(at) } }, { createdAt: new Date(at), id: { lt: 'abc' } }],
    });
  });
});

describe('boardThreadStartersFor', () => {
  it('is a message under no other that the reader may see, or that has public replies', () => {
    const reader = { id: 'user-1', isModerator: false };

    expect(boardThreadStartersFor(reader)).toEqual({
      AND: [
        isUnset('parentId'),
        { OR: [boardMessagesVisibleTo(reader), { replyCount: { gt: 0 } }] },
      ],
    });
  });
});
