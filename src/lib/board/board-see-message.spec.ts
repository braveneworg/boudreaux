/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { canSeeBoardMessage, isBoardMessagePublic, NOTHING_HIDES_IT } from './board-see-message';

describe('canSeeBoardMessage', () => {
  const message = { authorId: 'author', status: 'APPROVED', ...NOTHING_HIDES_IT } as const;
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

  it.each([
    ['its author', author, true],
    ['a moderator', moderator, false],
    ['another member', member, false],
    ['a guest', null, false],
  ])('shows an archived message to %s: %s', (_name, viewer, expected) => {
    expect(canSeeBoardMessage({ ...message, archivedAt: new Date(0) }, viewer)).toBe(expected);
  });

  it.each(['threadArchivedAt', 'topicArchivedAt'] as const)(
    'hides a message with %s from its author too',
    (stamp) => {
      expect(canSeeBoardMessage({ ...message, [stamp]: new Date(0) }, author)).toBe(false);
    }
  );
});

describe('isBoardMessagePublic', () => {
  const approved = { authorId: 'author', status: 'APPROVED', ...NOTHING_HIDES_IT } as const;

  it.each([
    ['an approved message', approved, true],
    ['a held message', { ...approved, status: 'HELD' }, false],
    ['a message a moderator removed', { ...approved, status: 'REMOVED' }, false],
    ['an archived message', { ...approved, archivedAt: new Date(0) }, false],
    ['an approved message hidden with its author', { ...approved, hiddenAt: new Date(0) }, false],
  ])('answers for %s', (_what, message, isPublic) => {
    expect(isBoardMessagePublic(message)).toBe(isPublic);
  });
});
