/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

// Runs once, before any spec of the `db-contract` vitest project. See
// `createUniqueIndexes` for why the specs do not make their own.

import {
  closeContractDatabase,
  createUniqueIndexes,
} from './src/test-utils/contract-db/contract-database';

export const setup = async (): Promise<void> => {
  await createUniqueIndexes();
  await closeContractDatabase();
};
