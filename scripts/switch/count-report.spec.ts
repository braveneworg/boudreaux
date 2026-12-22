/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { formatCountReport } from './count-report';

import type { CountReport } from './count-reads';

const EMPTY: CountReport = {
  collections: [],
  orphans: [],
  unknownFields: [],
  retired: [],
  countedOnly: [],
  unlisted: [],
};

const sectionOf = (report: Partial<CountReport>, heading: string): string[] => {
  const lines = formatCountReport({ ...EMPTY, ...report });
  const start = lines.indexOf(heading);
  const end = lines.findIndex(
    (line, index) => index > start && line !== '' && !line.startsWith('  ')
  );
  return lines.slice(start + 1, end === -1 ? undefined : end).filter((line) => line !== '');
};

describe('formatCountReport', () => {
  it('prints each model’s documents under its old and its new name', () => {
    expect(
      sectionOf(
        {
          collections: [
            { model: 'user', oldName: 'User', newName: 'users', old: 2, new: null },
            { model: 'release', oldName: 'Release', newName: 'releases', old: null, new: 0 },
          ],
        },
        'Documents, old name → new name:'
      )
    ).toEqual(['  User → users: 2 → none', '  Release → releases: none → 0']);
  });

  it('prints the orphaned rows per relation, and says purchases and bans are kept', () => {
    expect(
      sectionOf(
        {
          orphans: [
            { parent: 'user', child: 'session', field: 'userId', rule: 'cascade', rows: 3 },
            {
              parent: 'release',
              child: 'releasePurchase',
              field: 'releaseId',
              rule: 'cascade',
              rows: 1,
            },
            {
              parent: 'user',
              child: 'bannedIdentity',
              field: 'bannedByAdminId',
              rule: 'restrict',
              rows: 2,
            },
          ],
        },
        'Rows whose parent is not stored:'
      )
    ).toEqual([
      '  session.userId → user (cascade): 3',
      '  releasePurchase.releaseId → release (cascade): 1, kept: purchases are never removed',
      '  bannedIdentity.bannedByAdminId → user (restrict): 2, kept: bans are never removed',
    ]);
  });

  it('prints the fields no schema names, per collection', () => {
    expect(
      sectionOf(
        { unknownFields: [{ collection: 'Verification', field: 'legacy', documents: 2 }] },
        'Fields no schema names:'
      )
    ).toEqual(['  Verification.legacy: 2 documents']);
  });

  it('prints a retired collection with the rows still linking to it', () => {
    expect(
      sectionOf(
        {
          retired: [
            {
              oldName: 'Tag',
              newName: 'tags',
              old: 1,
              new: null,
              links: [{ model: 'release', field: 'tagId', rows: 4 }],
            },
          ],
        },
        'Retired collections, old name → new name:'
      )
    ).toEqual(['  Tag → tags: 1 → none; linked from release.tagId: 4']);
  });

  it('prints the collections left alone', () => {
    expect(
      sectionOf(
        { countedOnly: [{ name: 'ChatMessage', documents: null }] },
        'Counted only, never changed:'
      )
    ).toEqual(['  ChatMessage: none']);
  });

  it('prints the collections no list names', () => {
    expect(
      sectionOf({ unlisted: [{ name: 'Leftover', documents: 1 }] }, 'Collections no list names:')
    ).toEqual(['  Leftover: 1']);
  });

  it('says none for a section with nothing in it', () => {
    expect(sectionOf({}, 'Rows whose parent is not stored:')).toEqual(['  none']);
  });
});
