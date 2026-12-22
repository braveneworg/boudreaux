/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { compareCounts, type CountsBefore } from './verify-checks';

import type { RemovedEntry } from './removed-file';

const BEFORE: CountsBefore = {
  collections: [
    { oldName: 'User', newName: 'users', old: 9, new: null },
    { oldName: 'Session', newName: 'sessions', old: 4, new: 0 },
    { oldName: 'Playlist', newName: 'playlists', old: null, new: null },
  ],
  countedOnly: [{ name: 'ChatMessage', documents: 2 }],
};

const REMOVED: RemovedEntry[] = [
  { kind: 'row', collection: 'Session', document: { _id: 's1' } },
  { kind: 'field', collection: 'User', id: 'u1', field: 'legacy', value: 1 },
  { kind: 'kept', collection: 'ReleasePurchase', id: 'p1' },
];

const stored = (...entries: Array<[string, number]>): Map<string, number> => new Map(entries);

describe('compareCounts', () => {
  it('finds nothing when each new name holds the count before, less the rows removed', () => {
    expect(
      compareCounts(BEFORE, REMOVED, stored(['users', 9], ['sessions', 3], ['ChatMessage', 2]))
    ).toEqual([]);
  });

  it('names a collection that holds a different count', () => {
    expect(
      compareCounts(BEFORE, REMOVED, stored(['users', 8], ['sessions', 3], ['ChatMessage', 2]))
    ).toEqual(['users holds 8 documents; expected 9 (User held 9, the clean-up removed 0)']);
  });

  it('counts a model that was stored under neither name as expecting none', () => {
    expect(
      compareCounts(
        BEFORE,
        REMOVED,
        stored(['users', 9], ['sessions', 3], ['playlists', 1], ['ChatMessage', 2])
      )
    ).toEqual([
      'playlists holds 1 documents; expected 0 (Playlist held 0, the clean-up removed 0)',
    ]);
  });

  it('names a collection left alone whose count changed', () => {
    expect(compareCounts(BEFORE, REMOVED, stored(['users', 9], ['sessions', 3]))).toEqual([
      'ChatMessage holds 0 documents; it is left alone and held 2',
    ]);
  });
});
