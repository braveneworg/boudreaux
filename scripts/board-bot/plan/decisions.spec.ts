/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { yearBefore } from './calendar';
import { UNWANTED_ADDRESS } from './compose';
import { planDecisions } from './decisions';
import { seededRandom } from './random';

const YEAR = yearBefore(new Date('2026-12-27T18:00:00Z'));
const AT = new Date('2026-05-01T10:00:00Z');

const plan = (held: Parameters<typeof planDecisions>[0]['held']) =>
  planDecisions({ held, span: YEAR, random: seededRandom('decisions') });

describe('planDecisions', () => {
  it('lets through what is about the site, and removes what is not wanted', () => {
    const decisions = plan([
      { id: 'm1', topicId: 't1', at: AT, text: 'Nyquil: https://fakefourrecords.com/videos' },
      { id: 'm2', topicId: 't1', at: AT, text: `Cheap watches ${UNWANTED_ADDRESS}1234` },
    ]);

    expect(decisions.map(({ messageId, decision }) => [messageId, decision])).toEqual([
      ['m1', 'approve'],
      ['m2', 'remove'],
    ]);
  });

  it('dates each after its post, and none after the year', () => {
    const late = new Date(YEAR.to.getTime() - 60_000);
    const undated = new Date(YEAR.to.getTime() + 60_000);

    const [soon, last, now] = plan(
      [AT, late, undated].map((at, index) => ({ id: `m${index}`, topicId: 't1', at, text: 'x' }))
    );

    expect(soon?.at.getTime()).toBeGreaterThan(AT.getTime());
    expect(last?.at).toEqual(YEAR.to);
    expect(now?.at).toEqual(undated);
  });

  it('shares the topics out among the moderators, one to a topic', () => {
    const held = Array.from({ length: 12 }, (_, index) => ({
      id: `m${index}`,
      topicId: `t${index % 6}`,
      at: AT,
      text: 'x',
    }));

    const byTopic = Map.groupBy(plan(held), ({ topicId }) => topicId);

    expect(
      [...byTopic.values()].map((decisions) => new Set(decisions.map((d) => d.moderator)).size)
    ).toEqual([1, 1, 1, 1, 1, 1]);
    expect(new Set(plan(held).map(({ moderator }) => moderator)).size).toBe(3);
  });
});
