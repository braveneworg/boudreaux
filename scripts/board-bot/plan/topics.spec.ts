/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { BOARD_CATEGORIES } from '@/lib/constants/board-categories';

import { yearBefore } from './calendar';
import { BOTS } from './cast';
import { seededRandom } from './random';
import { accountsBy, planTopics, redateTopics } from './topics';

const YEAR = yearBefore(new Date('2026-12-27T18:00:00Z'));
const planned = planTopics({ have: [], span: YEAR, random: seededRandom('topics') });

describe('planTopics', () => {
  it('starts one topic in each category', () => {
    expect(planned.map(({ category }) => category).sort()).toEqual([...BOARD_CATEGORIES].sort());
  });

  it('has each bot start one', () => {
    expect(planned.map(({ creator }) => creator).sort()).toEqual(
      BOTS.map(({ username }) => username).sort()
    );
  });

  it('starts them in order in the first two months, after every account was made', () => {
    const times = planned.map(({ at }) => at.getTime());

    expect([...times].sort((a, b) => a - b)).toEqual(times);
    expect(times.at(0)).toBeGreaterThan(accountsBy(YEAR).getTime());
    expect(times.at(-1)).toBeLessThan(new Date('2026-03-01T00:00:00Z').getTime());
  });

  it('starts General first', () => {
    expect(planned.at(0)?.category).toBe('GENERAL');
  });

  it('leaves out the categories whose topic is there', () => {
    const missing = planTopics({
      have: ['GENERAL', 'VINYL'],
      span: YEAR,
      random: seededRandom('topics'),
    });

    expect(missing).toHaveLength(42);
    expect(missing.map(({ category }) => category)).not.toContain('VINYL');
  });
});

describe('redateTopics', () => {
  it('dates only those a stopped run left at the day it ran', () => {
    const dated = { id: 'a', at: new Date('2026-01-20T00:00:00Z') };
    const undated = { id: 'b', at: new Date('2026-12-20T00:00:00Z') };

    const redated = redateTopics([dated, undated], { span: YEAR, random: seededRandom('late') });

    expect(redated.map(({ id }) => id)).toEqual(['b']);
    expect(redated.at(0)?.at.getTime()).toBeGreaterThan(accountsBy(YEAR).getTime());
    expect(redated.at(0)?.at.getTime()).toBeLessThan(new Date('2026-03-01T00:00:00Z').getTime());
  });
});
