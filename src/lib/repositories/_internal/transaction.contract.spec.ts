/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { ObjectId } from 'mongodb';

import { closeDataConnection, dataModel } from '@/lib/mongoose';
import { DataError } from '@/lib/types/domain/errors';
import { countRows, readRow } from '@/test-utils/contract-db/contract-database';
import { sampleSeeder } from '@/test-utils/contract-db/sample-rows';

import { runTransaction } from './transaction';

// Contract: the one transaction helper (ADR-0036) keeps all of its writes or
// none, passes a repository's own failure on as it is, and runs again when
// MongoDB reports a transient error such as a lost write conflict. Runs only
// under `pnpm run test:db`.

const prefix = `__contract:${randomUUID()}:`;

const { seed, removeSeeded } = sampleSeeder(prefix);

/** A promise and the function that settles it, to hold one transaction open. */
const gate = (): { opened: Promise<void>; open: () => void } => {
  let open = (): void => {};
  const opened = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { opened, open };
};

const itemCountOf = async (id: string): Promise<number> =>
  (await readRow('playlist', id, ['itemCount'])).itemCount;

afterAll(async () => {
  await removeSeeded();
  await closeDataConnection();
});

describe('runTransaction (Docker Mongo contract)', () => {
  it('keeps every write when the work succeeds', async () => {
    const id = await seed('playlist', { itemCount: 0 });

    await runTransaction(async (session) => {
      await dataModel('playlist').updateOne({ _id: id }, { $inc: { itemCount: 1 } }, { session });
      await dataModel('playlist').updateOne({ _id: id }, { $inc: { itemCount: 1 } }, { session });
    });

    await expect(itemCountOf(id)).resolves.toBe(2);
  });

  it('keeps no write when the work fails, and lets the failure through as Mongoose threw it', async () => {
    const id = await seed('playlist', { itemCount: 0 });
    const name = `${prefix}never-kept`;

    const outcome = runTransaction(async (session) => {
      await dataModel('playlist').updateOne({ _id: id }, { $inc: { itemCount: 1 } }, { session });
      await dataModel('producer').create([{ name }], { session });
      await dataModel('producer').findById('not-an-id', null, { session }).lean();
    });

    await expect(outcome).rejects.toMatchObject({ name: 'CastError', path: '_id' });
    await expect(itemCountOf(id)).resolves.toBe(0);
    await expect(countRows('producer', { name })).resolves.toBe(0);
  });

  it('passes on a failure the work raises itself, as it is', async () => {
    const refused = new DataError('LIMIT_EXCEEDED', 'Playlist is full');

    await expect(runTransaction(() => Promise.reject(refused))).rejects.toBe(refused);
  });

  it('runs the work once when the failure is not a transient one', async () => {
    const work = vi.fn(async () => {
      await dataModel('playlist').findOne({ _id: new ObjectId() }).orFail();
    });

    await expect(runTransaction(work)).rejects.toMatchObject({ name: 'DocumentNotFoundError' });
    expect(work).toHaveBeenCalledTimes(1);
  });

  it('runs the work again when it loses a write conflict, until it is kept', async () => {
    const id = await seed('playlist', { itemCount: 0 });
    const firstWrote = gate();
    const secondTried = gate();
    let secondAttempts = 0;

    // The first holds its write open until the second has lost to it.
    const first = runTransaction(async (session) => {
      await dataModel('playlist').updateOne({ _id: id }, { $inc: { itemCount: 1 } }, { session });
      firstWrote.open();
      await secondTried.opened;
    });
    await firstWrote.opened;
    const second = runTransaction(async (session) => {
      secondAttempts += 1;
      if (secondAttempts > 1) secondTried.open();
      await dataModel('playlist').updateOne({ _id: id }, { $inc: { itemCount: 1 } }, { session });
    });
    await Promise.all([first, second]);

    expect({ count: await itemCountOf(id), retried: secondAttempts > 1 }).toEqual({
      count: 2,
      retried: true,
    });
  });
});
