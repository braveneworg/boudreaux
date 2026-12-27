/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { requireContractDatabaseUrl } from '@/test-utils/contract-db/contract-database';

import { openDatabase, type ToolDatabase } from '../../database/open-database';

/** For the contract specs: a database one spec has to itself on the Docker Mongo. */
export const openOwnDatabase = (): ToolDatabase => {
  const address = new URL(requireContractDatabaseUrl());
  address.pathname = `/boudreaux-contract-board-bot-${randomUUID().slice(0, 8)}`;
  return openDatabase(address.href);
};

/** Drops the spec's database and closes it. */
export const dropOwnDatabase = async (database: ToolDatabase): Promise<void> => {
  const connection = await database.connection();
  if (!connection.name.startsWith('boudreaux-contract-board-bot-')) {
    throw new Error('That database is not a spec’s own');
  }
  await connection.dropDatabase();
  await database.close();
};
