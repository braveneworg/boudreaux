/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import mongoose, { type Connection } from 'mongoose';

import {
  countRows,
  readDocument,
  requireContractDatabaseUrl,
} from '@/test-utils/contract-db/contract-database';
import { DELETE_RULES, type DeleteRule } from '@/test-utils/contract-db/delete-rules';
import type { sampleSeeder } from '@/test-utils/contract-db/sample-rows';
import type { ContractModel } from '@/test-utils/contract-db/stored-rows';

import { bindModels } from '../src/bind';

/**
 * What this package's contract specs share. It is not part of the package:
 * it sits outside `src/`, `index.ts` does not export it, and nothing but a
 * `*.contract.spec.ts` here imports it. The connection it opens is the
 * spec's, on the Docker MongoDB, where the application's contract helpers
 * (`src/test-utils/contract-db`) seed and read.
 */

/**
 * A connection of the spec's own on the Docker MongoDB, with the models
 * bound, opened as the package's callers open theirs. The spec closes it.
 */
export const openContractConnection = (): Promise<Connection> =>
  bindModels(mongoose.createConnection()).openUri(requireContractDatabaseUrl(), {
    autoIndex: false,
    autoCreate: false,
  });

/** What a row's link reads now: the row it names, null, or that the row is gone. */
export const linkOf = async (
  child: ContractModel,
  field: string,
  id: string
): Promise<string | null> => {
  const document = await readDocument(child, id);
  const link: unknown = document === null ? 'row gone' : Reflect.get(document, field);
  return link === null ? null : String(link);
};

export const isStored = async (model: ContractModel, id: string): Promise<boolean> =>
  (await countRows<ContractModel>(model, { id })) === 1;

/** How a removal ended: how many records went, or what it was refused with. */
export const outcomeOf = async (remove: () => Promise<number>): Promise<unknown> => {
  try {
    return await remove();
  } catch (error) {
    return error instanceof Error
      ? { name: error.name, message: error.message, rule: Reflect.get(error, 'rule') }
      : String(error);
  }
};

/** Every rule of the contract's own list, named for a test's title. */
export const RULE_CASES = DELETE_RULES.map((rule) => ({
  name: `${rule.child}.${rule.field} -> ${rule.parent}: ${rule.rule}`,
  rule,
}));

/** A parent with a row pointing at it, and another parent with a row of its own. */
export const seedPair = async (
  seed: ReturnType<typeof sampleSeeder>['seed'],
  rule: DeleteRule
): Promise<Record<'parentId' | 'otherId' | 'childId' | 'siblingId', string>> => {
  const parentId = await seed(rule.parent);
  const otherId = await seed(rule.parent);
  const childId = await seed(rule.child, { [rule.field]: parentId });
  const siblingId = await seed(rule.child, { [rule.field]: otherId });
  return { parentId, otherId, childId, siblingId };
};
