/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { toVisits } from './visits';

describe('toVisits', () => {
  it('gathers what one bot does in one topic into one visit, in the order planned', () => {
    const deeds = [
      { topicId: 't1', username: 'a', name: 1 },
      { topicId: 't2', username: 'a', name: 2 },
      { topicId: 't1', username: 'b', name: 3 },
      { topicId: 't1', username: 'a', name: 4 },
    ];

    expect(toVisits(deeds)).toEqual([
      { topicId: 't1', username: 'a', deeds: [deeds[0], deeds[3]] },
      { topicId: 't2', username: 'a', deeds: [deeds[1]] },
      { topicId: 't1', username: 'b', deeds: [deeds[2]] },
    ]);
  });

  it('answers none for nothing to do', () => {
    expect(toVisits([])).toEqual([]);
  });
});
