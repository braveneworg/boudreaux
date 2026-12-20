/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { DELETE_RULES } from '@fakefour/data-models';

import {
  schemaDeleteRules,
  type SchemaDeleteRule,
} from '@/test-utils/contract-db/library-delete-rules';

// While both libraries are present, the delete function must apply the rules
// Prisma applies: one for every relation in the Prisma schema, and no other.

const describeRule = ({ parent, child, field, rule }: SchemaDeleteRule): string =>
  `${child}.${field} -> ${parent}: ${rule}`;

describe('the delete rules the package lists', () => {
  it('are the rules of every relation in the Prisma schema, and no other', () => {
    expect(DELETE_RULES.map(describeRule).sort()).toEqual(
      schemaDeleteRules().map(describeRule).sort()
    );
  });
});
