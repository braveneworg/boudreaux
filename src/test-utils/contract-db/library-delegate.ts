/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { namedFields, type RowMatch } from './documents';

import type { ContractModel } from './stored-rows';

/** A row match as the library's filter: the same, but for one of several values. */
export const toWhere = <M extends ContractModel>(
  model: M,
  match: RowMatch<M>
): Record<string, unknown> =>
  Object.fromEntries(
    namedFields(model, match).map(([field, value]) => [
      field,
      Array.isArray(value) ? { in: value } : value,
    ])
  );

/** The calls the `library-*` modules make on a model they are handed by name. */
interface ModelDelegate {
  create: (args: { data: object }) => Promise<object>;
  update: (args: { where: { id: string }; data: object }) => Promise<{ id: string }>;
  /** Ordered by the model's key: `id`, or the text key of a model keyed by text. */
  findMany: (args: {
    where: object;
    orderBy: Record<string, 'asc'>;
  }) => Promise<Array<{ id: string }>>;
  delete: (args: { where: { id: string } }) => Promise<object>;
  deleteMany: (args: { where: object }) => Promise<{ count: number }>;
}

// Safe: every `ContractModel` is the client name of a model, whose delegate has
// these calls. `stored-shape.contract.spec.ts` creates a row of each.
export const delegateOf = (client: object, model: ContractModel): ModelDelegate =>
  Reflect.get(client, model) as ModelDelegate;
