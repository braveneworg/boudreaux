/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { closeDataConnection, dataModel } from '@/lib/mongoose';
import { deleteRows, insertRow } from '@/test-utils/contract-db/contract-database';

import { toDataError } from './map-mongo-error';

// Contract: the errors MongoDB and Mongoose really throw get the codes
// the layers above act on. Each case catches what the query throws and hands
// it to `toDataError`, as a repository's edge does. Runs only under
// `pnpm run test:db`.

const prefix = `__contract:${randomUUID()}:`;
const takenName = `${prefix}taken`;

beforeAll(async () => {
  await insertRow('producer', { name: takenName });
});

afterAll(async () => {
  await deleteRows('producer', { name: { startsWith: prefix } });
  await closeDataConnection();
});

describe('a Mongoose failure (Docker Mongo contract)', () => {
  it('is DUPLICATE when a unique index already holds the value, naming the index only', async () => {
    const failure = await dataModel('producer').create({ name: takenName }).catch(toDataError);

    expect(failure).toMatchObject({
      code: 'DUPLICATE',
      message: 'Duplicate key on Producer_name_key',
    });
  });

  it('is VALIDATION when a filter holds a malformed id', async () => {
    const failure = await dataModel('producer').findById('not-an-id').lean().catch(toDataError);

    expect(failure).toMatchObject({ code: 'VALIDATION', message: 'Malformed value at _id' });
  });

  it('is VALIDATION when a write holds a malformed id', async () => {
    const write = { name: `${prefix}malformed`, createdBy: 'not-an-id' };

    const failure = await dataModel('producer').create(write).catch(toDataError);

    expect(failure).toMatchObject({
      code: 'VALIDATION',
      message: 'Malformed value at createdBy',
    });
  });

  it('is NOT_FOUND when a document required to be there is not', async () => {
    const missing = '0123456789abcdef01234567';

    const failure = await dataModel('producer')
      .findById(missing)
      .orFail()
      .lean()
      .catch(toDataError);

    expect(failure).toMatchObject({ code: 'NOT_FOUND' });
  });
});
