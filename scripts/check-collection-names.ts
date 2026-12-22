/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
/*
 * Refuses a deploy while the database still has a collection under the name
 * Prisma stored it by (ADR-0036). This version reads the new names, so it
 * would find an empty site, and a purchase it stored would be out of the
 * older version's sight. Both deploys run it before they change anything:
 * `deploy.yml` and `deploy-stripe-webhook.yml`. It only reads.
 *
 * Usage: DATABASE_URL='mongodb://…' pnpm exec tsx scripts/check-collection-names.ts
 */
import { pathToFileURL } from 'node:url';

import { MODEL_DEFINITIONS } from '@fakefour/data-models';

import { withDatabase } from './database/with-database';

import type { Db } from 'mongodb';

/** Prisma named each collection after its model. */
const OLD_NAMES = new Set<string>(Object.values(MODEL_DEFINITIONS).map(({ name }) => name));

/** The collections of `db` that still have their old name, sorted. */
export const findOldCollections = async (db: Db): Promise<string[]> => {
  const collections = await db.listCollections({}, { nameOnly: true }).toArray();
  return collections
    .map(({ name }) => name)
    .filter((name) => OLD_NAMES.has(name))
    .sort();
};

const main = async (db: Db): Promise<void> => {
  const old = await findOldCollections(db);
  if (old.length > 0) {
    console.error(
      `Not deploying: these collections still have the names Prisma gave them:\n${old.join('\n')}\n` +
        'Rename them first (docs/adr/0036-mongoose-replaces-prisma.md).'
    );
    process.exitCode = 1;
    return;
  }
  console.info('No collection has a name from before ADR-0036.');
};

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  withDatabase(main).catch((error: unknown) => {
    console.error(
      'The collection names could not be checked:',
      error instanceof Error ? error.message : error
    );
    process.exitCode = 1;
  });
}
