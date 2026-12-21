/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import 'server-only';

import { MODEL_DEFINITIONS } from '@fakefour/data-models';
import { mongodbAdapter } from 'better-auth/adapters/mongodb';

import { dataConnection } from '@/lib/mongoose';

import type { AggregateOptions, Collection, Db, Document } from 'mongodb';

/** Where better-auth keeps each of its tables: the collection of the model with that name. */
export const AUTH_COLLECTIONS = {
  user: { modelName: MODEL_DEFINITIONS.user.collection },
  account: { modelName: MODEL_DEFINITIONS.account.collection },
  session: { modelName: MODEL_DEFINITIONS.session.collection },
  verification: { modelName: MODEL_DEFINITIONS.verification.collection },
} as const;

/** The collection methods better-auth's MongoDB adapter calls, beside `aggregate` and `createIndex`. */
const FORWARDED = [
  'insertOne',
  'findOneAndUpdate',
  'findOneAndDelete',
  'updateMany',
  'deleteOne',
  'deleteMany',
] as const satisfies ReadonlyArray<keyof Collection>;

const openCollection = async (name: string): Promise<Collection> => {
  const { db } = await dataConnection().asPromise();
  if (!db) throw new Error('The database connection was closed');
  return db.collection(name);
};

const lazyCollection = (name: string): Record<string, unknown> => ({
  ...Object.fromEntries(
    FORWARDED.map((method) => [
      method,
      async (...given: unknown[]): Promise<unknown> => {
        const collection = await openCollection(name);
        return Reflect.apply(Reflect.get(collection, method), collection, given);
      },
    ])
  ),
  aggregate: (pipeline: Document[], options: AggregateOptions) => ({
    toArray: async (): Promise<Document[]> =>
      (await openCollection(name)).aggregate(pipeline, options).toArray(),
  }),
  // `pnpm run db:indexes` makes every index there is, from the schemas (ADR-0036).
  // The adapter would make the ones better-auth declares, during a sign-in.
  createIndex: async (): Promise<void> => undefined,
});

/**
 * The application's database, opened on first use. better-auth takes its
 * database when `auth.ts` is imported, which a build does with none to reach.
 */
// Safe: the adapter only ever calls `collection`, and on what it answers only
// the methods above; `auth-database.spec.ts` and the auth contracts call each.
const lazyDatabase = { collection: lazyCollection } as unknown as Db;

/**
 * better-auth's MongoDB adapter, on the application's Mongoose connection.
 * It is given no client, so it opens no transaction, as with Prisma before it.
 *
 * It keeps an id it is given, even one that is no ObjectId: better-auth stores
 * some verifications under a 43-character id of its own, as text.
 */
export const authDatabase = mongodbAdapter(lazyDatabase);
