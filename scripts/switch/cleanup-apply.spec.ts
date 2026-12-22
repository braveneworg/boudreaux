/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { removalBatches } from './cleanup-apply';

import type { RemovedEntry } from './removed-file';

const row = (collection: string, id: string): RemovedEntry => ({
  kind: 'row',
  collection,
  document: { _id: id },
});

describe('removalBatches', () => {
  // The planner records a row only after the row it hangs from, so the
  // children come first when the list is read backwards.
  it('removes children before the rows they hang from', () => {
    const entries = [row('tours', 't1'), row('tourDates', 'd1'), row('tourDateImages', 'i1')];

    expect(removalBatches(entries).map(({ collection }) => collection)).toEqual([
      'tourDateImages',
      'tourDates',
      'tours',
    ]);
  });

  it('removes the consecutive rows of one collection together', () => {
    const entries = [row('tours', 't1'), row('tours', 't2'), row('tourDates', 'd1')];

    expect(removalBatches(entries)).toEqual([
      { collection: 'tourDates', ids: ['d1'] },
      { collection: 'tours', ids: ['t2', 't1'] },
    ]);
  });

  it('keeps a collection that appears again later as a batch of its own', () => {
    const entries = [row('a', '1'), row('b', '2'), row('a', '3')];

    expect(removalBatches(entries).map(({ collection }) => collection)).toEqual(['a', 'b', 'a']);
  });

  it('leaves out everything that is not a row', () => {
    const entries: RemovedEntry[] = [{ kind: 'kept', collection: 'releasePurchases', id: 'p' }];

    expect(removalBatches(entries)).toEqual([]);
  });
});
