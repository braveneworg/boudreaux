/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { yearBefore } from './calendar';
import { seededRandom } from './random';
import { planVotes, type MessageState } from './votes';

const YEAR = yearBefore(new Date('2026-12-27T18:00:00Z'));
const HOUR = 60 * 60 * 1000;

const messages = Array.from({ length: 500 }, (_, index): MessageState => ({
  id: `m${index}`,
  topicId: `t${index % 44}`,
  author: 'side-b-bot',
  at: new Date(YEAR.from.getTime() + (index + 1) * 17 * HOUR),
}));

const plan = (target: number, cast: Parameters<typeof planVotes>[0]['cast'] = []) =>
  planVotes({ messages, target, cast, span: YEAR, random: seededRandom('votes') });

const planned = plan(800);

describe('planVotes', () => {
  it('casts the votes asked for, most of them up', () => {
    const up = planned.filter(({ value }) => value === 1).length;

    expect(planned).toHaveLength(800);
    expect(up / 800).toBeGreaterThan(0.8);
    expect(up / 800).toBeLessThan(0.95);
  });

  it('has nobody vote twice on one message, or on their own', () => {
    const pairs = planned.map(({ messageId, voter }) => `${messageId} ${voter}`);

    expect(new Set(pairs).size).toBe(800);
    expect(planned.filter(({ voter }) => voter === 'side-b-bot')).toEqual([]);
  });

  it('dates each vote after its message and inside the year', () => {
    const at = new Map(messages.map((message) => [message.id, message.at]));

    expect(planned.filter((vote) => vote.at <= (at.get(vote.messageId) ?? vote.at))).toEqual([]);
    expect(planned.filter((vote) => vote.at > YEAR.to)).toEqual([]);
  });

  it('never repeats a vote that is there, which would take it back', () => {
    const cast = planned.slice(0, 300);

    const more = plan(800, cast);
    const before = new Set(cast.map(({ messageId, voter }) => `${messageId} ${voter}`));

    expect(more).toHaveLength(500);
    expect(more.filter(({ messageId, voter }) => before.has(`${messageId} ${voter}`))).toEqual([]);
  });

  it('keeps the voters of one topic few, so that each visit is worth it', () => {
    const voters = new Set(planned.filter(({ topicId }) => topicId === 't1').map((v) => v.voter));

    expect(voters.size).toBeLessThanOrEqual(12);
  });
});
