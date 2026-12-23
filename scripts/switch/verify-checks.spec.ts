/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import {
  compareCounts,
  retiredLeftIn,
  verifyReportOf,
  type CountsBefore,
  type SwitchFindings,
} from './verify-checks';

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

describe('retiredLeftIn', () => {
  it('names each retired collection still stored, under either name, with its documents', () => {
    expect(retiredLeftIn(stored(['Label', 3], ['tags', 0], ['users', 9]))).toEqual([
      'Label (3 documents)',
      'tags (0 documents)',
    ]);
  });

  it('names a collection Prisma left behind that is still stored', () => {
    expect(retiredLeftIn(stored(['VerificationToken', 4], ['users', 9]))).toEqual([
      'VerificationToken (4 documents)',
    ]);
  });

  it('finds none once clean-up dropped them all', () => {
    expect(retiredLeftIn(stored(['users', 9]))).toEqual([]);
  });
});

const CLEAN: SwitchFindings = {
  differences: [],
  oldNames: [],
  retiredLeft: [],
  indexConflicts: [],
  indexesMissing: 2,
};

describe('verifyReportOf', () => {
  it('passes, saying so for each check, when nothing was found', () => {
    expect(verifyReportOf(CLEAN)).toEqual({
      passed: true,
      lines: [
        'Counts: as expected',
        'Old names left: none',
        'Retired collections left: none',
        'Indexes that would be dropped: none',
        'Indexes the next deploy creates: 2',
      ],
    });
  });

  it.each<[keyof SwitchFindings, string]>([
    ['differences', 'Counts:'],
    ['oldNames', 'Old names left:'],
    ['retiredLeft', 'Retired collections left:'],
    ['indexConflicts', 'Indexes that would be dropped:'],
  ])('fails, listing what it found, on any %s', (check, heading) => {
    const { passed, lines } = verifyReportOf({ ...CLEAN, [check]: ['found'] });

    expect([passed, lines]).toEqual([false, expect.arrayContaining([heading, '  found'])]);
  });
});
