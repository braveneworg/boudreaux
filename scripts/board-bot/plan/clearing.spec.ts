/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { planClearing, type ClearingRows } from './clearing';

const message = (id: string, authorId: string, parentId: string | null = null, topicId = 't1') => ({
  id,
  authorId,
  parentId,
  topicId,
});

/** Two bots, and a topic of theirs each. */
const board: ClearingRows = {
  botIds: ['b1', 'b2'],
  topics: [
    { id: 't1', creatorId: 'b1' },
    { id: 't2', creatorId: 'b2' },
  ],
  messages: [
    message('m1', 'b1'),
    message('m2', 'b2', 'm1'),
    message('m3', 'b2'),
    message('m4', 'b2', null, 't2'),
  ],
};
const withMessages = (...more: ClearingRows['messages']): ClearingRows => ({
  ...board,
  messages: [...board.messages, ...more],
});

describe('planClearing', () => {
  it('takes everything when only bots wrote', () => {
    expect(planClearing(board)).toEqual({
      topicIds: ['t1', 't2'],
      messageIds: ['m1', 'm2', 'm3', 'm4'],
      botIds: ['b1', 'b2'],
      kept: { topicIds: [], messageIds: [], botIds: [] },
    });
  });

  it('keeps a thread a member answered, whole, and the topic it is in', () => {
    const plan = planClearing(withMessages(message('x1', 'member', 'm1')));

    expect(plan.messageIds).toEqual(['m3', 'm4']);
    expect(plan.topicIds).toEqual(['t2']);
    expect(plan.kept).toEqual({ topicIds: ['t1'], messageIds: ['m1', 'm2'], botIds: ['b1', 'b2'] });
  });

  it('keeps a topic a member started a thread in, but none of the bots’ own threads', () => {
    const plan = planClearing(withMessages(message('x1', 'member')));

    expect(plan.messageIds).toEqual(['m1', 'm2', 'm3', 'm4']);
    expect(plan.kept).toEqual({ topicIds: ['t1'], messageIds: [], botIds: ['b1'] });
    expect(plan.botIds).toEqual(['b2']);
  });

  it('takes what a bot wrote in a member’s topic, and never the topic', () => {
    const plan = planClearing({
      ...board,
      topics: [...board.topics, { id: 't9', creatorId: 'member' }],
      messages: [...board.messages, message('m9', 'b1', null, 't9')],
    });

    expect(plan.messageIds).toContain('m9');
    expect(plan.topicIds).not.toContain('t9');
    expect(plan.kept.topicIds).toEqual([]);
  });

  it('never names a member’s message', () => {
    const plan = planClearing(withMessages(message('x1', 'member', 'm1'), message('x2', 'member')));

    expect([...plan.messageIds, ...plan.kept.messageIds]).not.toContain('x1');
    expect([...plan.messageIds, ...plan.kept.messageIds]).not.toContain('x2');
  });
});
