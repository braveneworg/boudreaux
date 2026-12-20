/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { prisma } from '@/lib/prisma';

import { delegateOf, toWhere } from './library-delegate';

import type { RowMatch } from './documents';
import type { ContractModel } from './stored-rows';

/** Delete one row the way the repositories do, its model's delete rules applied. */
export const deleteThroughLibrary = async (model: ContractModel, id: string): Promise<void> => {
  await delegateOf(prisma, model).delete({ where: { id } });
};

/** Delete every row matched in one call, and answer how many rows of the model went. */
export const deleteManyThroughLibrary = async <M extends ContractModel>(
  model: M,
  match: RowMatch<M>
): Promise<number> =>
  (await delegateOf(prisma, model).deleteMany({ where: toWhere(model, match) })).count;
