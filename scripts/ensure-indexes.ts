/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
/*
 * Creates the indexes the schemas in `packages/data-models` declare, in
 * place of `prisma db push` (ADR-0036). It only ever adds an index. An
 * index the schemas no longer declare, or one stored differently from its
 * declaration, would have to be dropped: then the script creates nothing,
 * names each such index, and exits 1, so a deploy stops for a person to
 * decide.
 *
 * Usage: DATABASE_URL='mongodb://…' pnpm run db:indexes
 * Try it only against the Docker Mongo (root AGENTS.md, hard constraint 1).
 */
import { pathToFileURL } from 'node:url';

import { MODEL_DEFINITIONS, type IndexSpec } from '@fakefour/data-models';
import { MongoClient, MongoServerError, type Db } from 'mongodb';

/** An index as MongoDB lists it. */
interface StoredIndex {
  name?: string;
  key: Record<string, unknown>;
  unique?: boolean;
}

/** What one collection needs: the indexes to create, and those that would be dropped. */
interface IndexPlan {
  create: IndexSpec[];
  conflicts: string[];
}

/** What a run did: the indexes created, as `collection.name`, and each conflict found. */
interface IndexRun {
  created: string[];
  conflicts: string[];
}

/** The index MongoDB makes for every collection; no schema declares it. */
const ID_INDEX = '_id_';

/** MongoDB's code for a collection that does not exist yet. */
const NAMESPACE_NOT_FOUND = 26;

/** Keys compared in order: `{ a: 1, b: 1 }` and `{ b: 1, a: 1 }` are different indexes. */
const sameKeys = (left: Record<string, unknown>, right: Record<string, unknown>): boolean =>
  JSON.stringify(Object.entries(left)) === JSON.stringify(Object.entries(right));

const matches = (declared: IndexSpec, stored: StoredIndex): boolean =>
  sameKeys(declared.key, stored.key) && declared.unique === (stored.unique === true);

/** What `collection` needs so its indexes are those declared, without dropping one. */
export const planIndexes = (
  collection: string,
  declared: readonly IndexSpec[],
  existing: readonly StoredIndex[]
): IndexPlan => {
  const stored = existing.filter(({ name }) => name !== ID_INDEX);
  const conflicts = stored.flatMap((index) => {
    const declaration = declared.find(({ name }) => name === index.name);
    if (!declaration) {
      return [`${collection}.${String(index.name)} is not in the schema, so it would be dropped`];
    }
    return matches(declaration, index)
      ? []
      : [
          `${collection}.${String(index.name)} differs from the schema, so it would be dropped and made again`,
        ];
  });
  const create = declared.filter(({ name }) => !stored.some((index) => index.name === name));
  return { create, conflicts };
};

const storedIndexes = async (db: Db, collection: string): Promise<StoredIndex[]> => {
  try {
    return await db.collection(collection).indexes();
  } catch (error) {
    if (error instanceof MongoServerError && error.code === NAMESPACE_NOT_FOUND) return [];
    throw error;
  }
};

/**
 * Create every declared index `db` lacks, or, when any stored index would
 * have to be dropped, create none. Answers the indexes created, as
 * `collection.name`, and each conflict found.
 */
export const ensureIndexes = async (db: Db): Promise<IndexRun> => {
  const plans = await Promise.all(
    Object.values(MODEL_DEFINITIONS).map(async ({ collection, indexes }) => ({
      collection,
      ...planIndexes(collection, indexes, await storedIndexes(db, collection)),
    }))
  );
  const conflicts = plans.flatMap((plan) => plan.conflicts);
  if (conflicts.length > 0) return { created: [], conflicts };
  const created: string[] = [];
  for (const { collection, create } of plans) {
    for (const { name, key, unique } of create) {
      await db.collection(collection).createIndex(key, { name, ...(unique ? { unique } : {}) });
      created.push(`${collection}.${name}`);
    }
  }
  return { created, conflicts };
};

const main = async (): Promise<void> => {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is not set');
  const client = new MongoClient(url);
  try {
    const { created, conflicts } = await ensureIndexes(client.db());
    if (conflicts.length > 0) {
      console.error(
        `No index was created. These would have to be dropped:\n${conflicts.join('\n')}`
      );
      process.exitCode = 1;
      return;
    }
    console.info(
      `Created ${created.length} index(es).${created.map((name) => `\n${name}`).join('')}`
    );
  } finally {
    await client.close();
  }
};

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main().catch((error: unknown) => {
    console.error(
      'The indexes could not be checked:',
      error instanceof Error ? error.message : error
    );
    process.exitCode = 1;
  });
}
