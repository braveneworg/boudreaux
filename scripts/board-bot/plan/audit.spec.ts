/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { auditBoard, type AuditedRows } from './audit';

const at = (day: number, minute = 0): Date => new Date(Date.UTC(2026, 2, day, 10, minute));
const NOW = at(30);

/** A board on which nothing is wrong. */
const sound: AuditedRows = {
  accounts: [
    { id: 'u1', username: 'side-b-bot', at: at(1) },
    { id: 'u2', username: 'low-end-bot', at: at(1) },
  ],
  topics: [{ id: 't1', creatorId: 'u1', at: at(2) }],
  messages: [
    {
      id: 'm1',
      topicId: 't1',
      authorId: 'u2',
      parentId: null,
      at: at(3),
      decidedAt: at(4),
      text: 'Hi',
    },
    {
      id: 'm2',
      topicId: 't1',
      authorId: 'u1',
      parentId: 'm1',
      at: at(5),
      decidedAt: null,
      text: 'Hi',
    },
  ],
  votes: [{ messageId: 'm1', userId: 'u1', at: at(4, 1) }],
};

/** The first and second of two. */
const two = <T>([first, second]: readonly T[]): [T, T] => {
  if (first === undefined || second === undefined) throw new Error('There are not two');
  return [first, second];
};
const [first, second] = two(sound.messages);
const [sideB, lowEnd] = two(sound.accounts);
const auditWith = (changes: Partial<AuditedRows>): string[] =>
  auditBoard({ ...sound, ...changes }, NOW);

describe('auditBoard', () => {
  it('finds nothing wrong with a board whose dates hold', () => {
    expect(auditWith({})).toEqual([]);
  });

  it.each<[string, Partial<AuditedRows>]>([
    [
      '1 topics are older than the account that started them',
      { topics: [{ id: 't1', creatorId: 'u1', at: at(0) }] },
    ],
    ['1 messages are older than their topic', { messages: [{ ...first, at: at(2, -1) }] }],
    [
      '1 messages are older than their author’s account',
      { accounts: [sideB, { ...lowEnd, at: at(3, 1) }] },
    ],
    ['1 replies are older than what they answer', { messages: [first, { ...second, at: at(3) }] }],
    [
      '1 replies are older than what they answer',
      // Posted before it, but nobody could see it until a moderator let it through.
      { messages: [{ ...first, decidedAt: at(6) }, second], votes: [] },
    ],
    [
      '1 messages were decided on before they were posted',
      { messages: [{ ...first, decidedAt: at(2) }] },
    ],
    [
      '1 votes are older than their message',
      { votes: [{ messageId: 'm1', userId: 'u1', at: at(3, 1) }] },
    ],
    ['1 rows are dated in the future', { votes: [{ messageId: 'm1', userId: 'u1', at: at(31) }] }],
    ['1 usernames do not end in -bot', { accounts: [lowEnd, { ...sideB, username: 'side-b' }] }],
    [
      '1 messages name a record or a video before it was out',
      { messages: [{ ...first, text: 'Have you seen Nyquil yet?' }] },
    ],
  ])('reports that %s', (finding, changes) => {
    expect(auditWith(changes)).toEqual([finding]);
  });

  it('reports a member who posted faster than the board lets anyone', () => {
    const many = Array.from({ length: 11 }, (_, index) => ({ ...first, id: `x${index}` }));

    expect(auditWith({ messages: many, votes: [] })).toEqual([
      '1 minutes hold more posts by one member than the board allows',
    ]);
  });

  it('reports a member who started more topics in a day than the board lets anyone', () => {
    const many = Array.from({ length: 6 }, (_, index) => ({
      id: `t${index}`,
      creatorId: 'u1',
      at: at(2),
    }));

    expect(auditWith({ topics: many, messages: [], votes: [] })).toEqual([
      '1 days hold more topics by one member than the board allows',
    ]);
  });
});
