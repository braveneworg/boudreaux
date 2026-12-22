/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
/*
 * Query-plan guard. For each hot/growing query that the slow-query work
 * indexed (see `packages/data-models`), runs a MongoDB `explain` and asserts the
 * planner can serve it with an index scan (IXSCAN) rather than a full
 * collection scan (COLLSCAN).
 *
 * Why "considered" and not "winning": MongoDB is cost-based and will pick a
 * COLLSCAN over an IXSCAN on a tiny collection (scanning a handful of docs is
 * cheaper than an index lookup). The planner still enumerates every applicable
 * index plan and files the losers under `rejectedPlans`, so an index that is
 * APPLICABLE to a query shape appears in the plan set regardless of data size.
 * That applicability — plus the index physically existing — is what proves the
 * fix will hold at production scale, so it is what we assert here.
 *
 * E2E isolation: this connects ONLY to the local Docker MongoDB on
 * localhost:27018. It never reads a DB
 * URL from .env. Run after `pnpm run e2e:docker:up`, `pnpm run db:indexes` and a seed.
 */
import { pathToFileURL } from 'node:url';

import { boundModel } from '@fakefour/data-models';

import { requireE2eDatabaseUrl } from './database/e2e-url';
import { openDatabase } from './database/open-database';
import {
  analyzePlan,
  classifyPlan,
  type ExplainResult,
  type TargetResult,
} from './query-plans/analysis';
import { TARGETS, type QueryTarget } from './query-plans/targets';

import type { Connection } from 'mongoose';

/** Run the index, count and explain commands for one target and classify the result. */
const checkTarget = async (connection: Connection, target: QueryTarget): Promise<TargetResult> => {
  const { collection } = boundModel(connection, target.model);
  const [stored, docCount] = await Promise.all([
    collection.listIndexes().toArray(),
    collection.countDocuments(),
  ]);
  const explain: ExplainResult = await collection
    .find(target.filter, target.sort ? { sort: target.sort } : {})
    .explain('queryPlanner');

  return classifyPlan({
    verdict: analyzePlan(explain, target.acceptableLeadingFields),
    docCount,
    indexNames: stored.map(({ name }) => String(name)),
    requiredKeyPrefix: target.requiredKeyPrefix,
  });
};

const runChecks = async (): Promise<void> => {
  const url = requireE2eDatabaseUrl();
  const database = openDatabase(url);
  let failures = 0;

  try {
    const connection = await database.connection();
    console.info(`\nQuery-plan check against ${url}\n`);

    for (const target of TARGETS) {
      const { status, note, failed } = await checkTarget(connection, target);
      if (failed) failures += 1;

      console.info(`  [${status}] ${target.label}`);
      if (note) console.info(`         ${note}`);
    }

    console.info('');
    if (failures > 0) {
      console.error(`${failures} quer${failures === 1 ? 'y' : 'ies'} lack an applicable index.`);
      await database.close();
      process.exit(1);
    }
    console.info('All queries are index-served (or skipped on empty collections).');
  } finally {
    await database.close();
  }
};

const invokedDirectly = import.meta.url === pathToFileURL(process.argv[1] ?? '').href;
if (invokedDirectly) {
  runChecks().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
