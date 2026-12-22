/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { planIndexes } from './ensure-indexes';

const DECLARED = [
  { name: 'Tag_name_key', key: { name: 1 }, unique: true },
  { name: 'Tag_createdAt_idx', key: { createdAt: -1 }, unique: false },
] as const;

const ID_INDEX = { name: '_id_', key: { _id: 1 } };

describe('planIndexes', () => {
  it('creates every declared index a collection lacks', () => {
    expect(planIndexes('Tag', DECLARED, [ID_INDEX])).toEqual({
      create: [...DECLARED],
      conflicts: [],
    });
  });

  it('creates nothing when every index is there as declared', () => {
    const existing = [
      ID_INDEX,
      { name: 'Tag_name_key', key: { name: 1 }, unique: true },
      { name: 'Tag_createdAt_idx', key: { createdAt: -1 } },
    ];

    expect(planIndexes('Tag', DECLARED, existing)).toEqual({ create: [], conflicts: [] });
  });

  it('refuses an index the schema does not declare, which would be dropped', () => {
    const existing = [ID_INDEX, { name: 'Tag_slug_key', key: { slug: 1 }, unique: true }];

    expect(planIndexes('Tag', DECLARED, existing).conflicts).toEqual([
      'Tag.Tag_slug_key is not in the schema, so it would be dropped',
    ]);
  });

  it.each([
    ['its keys', { name: 'Tag_name_key', key: { name: -1 }, unique: true }],
    ['the order of its keys', { name: 'Tag_name_key', key: { name: 1, x: 1 }, unique: true }],
    ['whether it is unique', { name: 'Tag_name_key', key: { name: 1 } }],
  ])('refuses an index whose %s differ from the schema', (_difference, differing) => {
    expect(planIndexes('Tag', DECLARED, [ID_INDEX, differing]).conflicts).toEqual([
      'Tag.Tag_name_key differs from the schema, so it would be dropped and made again',
    ]);
  });

  it('tells keys in another order apart', () => {
    const declared = [{ name: 'T_a_b_idx', key: { a: 1, b: 1 }, unique: false }] as const;

    expect(
      planIndexes('T', declared, [{ name: 'T_a_b_idx', key: { b: 1, a: 1 } }]).conflicts
    ).toHaveLength(1);
  });
});
