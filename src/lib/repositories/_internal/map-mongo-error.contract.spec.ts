/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { closeDataConnection, dataModel } from '@/lib/mongoose';
import {
  deleteRows,
  ensureUniqueIndex,
  insertRow,
} from '@/test-utils/contract-db/contract-database';

import { runQuery } from './map-mongo-error';

// Contract: the errors MongoDB and Mongoose really throw get the codes
// Prisma's failures of the same kind get today. Runs only under
// `pnpm run test:db`.

const prefix = `__contract:${randomUUID()}:`;
const takenName = `${prefix}taken`;

beforeAll(async () => {
  await ensureUniqueIndex('producer', ['name'], 'Producer_name_key');
  await insertRow('producer', { name: takenName });
});

afterAll(async () => {
  await deleteRows('producer', { name: { startsWith: prefix } });
  await closeDataConnection();
});

describe('a Mongoose failure (Docker Mongo contract)', () => {
  it('is DUPLICATE when a unique index already holds the value, naming the index only', async () => {
    await expect(
      runQuery(() => dataModel('producer').create({ name: takenName }))
    ).rejects.toMatchObject({
      code: 'DUPLICATE',
      message: 'Duplicate key on Producer_name_key',
    });
  });

  it('is VALIDATION when a filter holds a malformed id', async () => {
    await expect(
      runQuery(() => dataModel('producer').findById('not-an-id').lean())
    ).rejects.toMatchObject({ code: 'VALIDATION', message: 'Malformed value at _id' });
  });

  it('is VALIDATION when a write holds a malformed id', async () => {
    const write = { name: `${prefix}malformed`, createdBy: 'not-an-id' };

    await expect(runQuery(() => dataModel('producer').create(write))).rejects.toMatchObject({
      code: 'VALIDATION',
      message: 'Malformed value at createdBy',
    });
  });

  it('is NOT_FOUND when a document required to be there is not', async () => {
    const missing = '0123456789abcdef01234567';

    await expect(
      runQuery(() => dataModel('producer').findById(missing).orFail().lean())
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
});
