/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { yearBefore } from './calendar';
import { seededRandom } from './random';
import { planReplies, type ThreadState } from './replies';

const YEAR = yearBefore(new Date('2026-12-27T18:00:00Z'));
const HOUR = 60 * 60 * 1000;

const threads = Array.from({ length: 1000 }, (_, index): ThreadState => ({
  id: `m${index}`,
  topicId: `t${index % 44}`,
  author: 'side-b-bot',
  at: new Date(YEAR.from.getTime() + (index + 1) * 8 * HOUR),
  replies: 0,
}));

const plan = (target: number, from = threads) =>
  planReplies({ threads: from, target, already: [], span: YEAR, random: seededRandom('replies') });

const planned = plan(300);

describe('planReplies', () => {
  it('writes the replies asked for, on about one thread in ten', () => {
    const answered = new Set(planned.map(({ parentId }) => parentId));

    expect(planned).toHaveLength(300);
    expect(answered.size).toBeGreaterThan(80);
    expect(answered.size).toBeLessThan(125);
  });

  it('dates each reply after the message it answers and the reply before it', () => {
    const byThread = Map.groupBy(planned, ({ parentId }) => parentId);
    const late = [...byThread].filter(([parentId, replies]) => {
      const start = threads.find(({ id }) => id === parentId)?.at.getTime() ?? 0;
      const times = [start, ...replies.map(({ at }) => at.getTime())];
      return times.some((time, index) => index > 0 && time <= (times[index - 1] ?? 0));
    });

    expect(late).toEqual([]);
  });

  it('dates nothing after the end of the year it fills', () => {
    expect(planned.filter(({ at }) => at > YEAR.to)).toEqual([]);
  });

  it('has nobody answer themselves', () => {
    const byThread = Map.groupBy(planned, ({ parentId }) => parentId);
    const alone = [...byThread.values()].filter((replies) =>
      ['side-b-bot', ...replies.map(({ author }) => author)].some(
        (author, index, all) => author === all[index + 1]
      )
    );

    expect(alone).toEqual([]);
  });

  it('counts the replies that are there, and leaves their threads alone', () => {
    const answered = threads.map((thread, index) =>
      index < 100 ? { ...thread, replies: 2 } : thread
    );

    const more = plan(300, answered);

    expect(more).toHaveLength(100);
    expect(more.filter(({ parentId }) => Number(parentId.slice(1)) < 100)).toEqual([]);
  });

  it('plans nothing when there are enough', () => {
    const answered = threads.slice(0, 1).map((thread) => ({ ...thread, replies: 12 }));

    expect(plan(10, answered)).toEqual([]);
  });
});
