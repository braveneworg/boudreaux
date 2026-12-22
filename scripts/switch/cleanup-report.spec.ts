/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { summarizeCleanup } from './cleanup-report';

import type { RemovedEntry } from './removed-file';

const ENTRIES: RemovedEntry[] = [
  { kind: 'row', collection: 'sessions', document: { _id: 's1', token: 'secret-token' } },
  { kind: 'row', collection: 'sessions', document: { _id: 's2' } },
  { kind: 'row', collection: 'Genre', document: { _id: 'g1', name: 'secret-genre' } },
  { kind: 'link', collection: 'urls', id: 'u1', field: 'releaseId', value: 'r1' },
  { kind: 'field', collection: 'users', id: 'u2', field: 'legacy', value: 'secret-value' },
  { kind: 'dropped', collection: 'Genre', indexes: [] },
  { kind: 'kept', collection: 'releasePurchases', id: 'p1' },
];

describe('summarizeCleanup', () => {
  it('counts each kind per collection, retired collections apart', () => {
    expect(summarizeCleanup(ENTRIES, [{ collection: 'Tag', links: 3 }])).toEqual([
      'Rows: 2',
      '  sessions: 2',
      'Links set to null: 1',
      '  urls.releaseId: 1',
      'Fields unset: 1',
      '  users.legacy: 1',
      'Retired collections dropped: 1',
      '  Genre: 1 documents',
      'Orphaned purchases kept: 1',
      'Retired collections kept, rows still link to them:',
      '  Tag: 3 rows',
    ]);
  });

  it('prints no stored value', () => {
    expect(summarizeCleanup(ENTRIES, []).join('\n')).not.toMatch(/secret/);
  });

  it('says so when there is nothing', () => {
    expect(summarizeCleanup([], [])).toEqual([
      'Rows: 0',
      'Links set to null: 0',
      'Fields unset: 0',
      'Retired collections dropped: 0',
      'Orphaned purchases kept: 0',
    ]);
  });
});
