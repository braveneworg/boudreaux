/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { DELETE_RULES, type DeleteRule } from '@fakefour/data-models';

import {
  DELETE_RULES as CONTRACT_DELETE_RULES,
  type DeleteRule as ContractDeleteRule,
} from '@/test-utils/contract-db/delete-rules';

// MongoDB has no relations, so nothing but this list says what a delete does
// to the rows that point at it. The contract specs keep a table of their own,
// written out, to judge the delete function by: a rule changed in one place
// and not the other fails here.

const describeRule = ({ parent, child, field, rule }: DeleteRule | ContractDeleteRule): string =>
  `${child}.${field} -> ${parent}: ${rule}`;

describe('the delete rules the package lists', () => {
  it('are the rules the contract specs judge the delete function by', () => {
    expect(DELETE_RULES.map(describeRule).sort()).toEqual(
      CONTRACT_DELETE_RULES.map(describeRule).sort()
    );
  });
});
