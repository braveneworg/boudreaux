/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
/*
 * Checks the switch (#984; the plan in
 * docs/auto-generated/2026-12-21-mongoose-switch-plan.md): each new name
 * holds what `switch:count --save` saw before, less the rows the clean-up
 * file lists; the collections left alone are unchanged; no old name is
 * left, so the deploy's name guard passes; and no stored index would have to
 * be dropped. Exits 1 on any difference, naming it. It only reads.
 *
 * Usage: DATABASE_URL='mongodb://…/<database>' pnpm run switch:verify \
 *          --before <saved count> [--removed <clean-up file>]
 */
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

import { MODEL_DEFINITIONS } from '@fakefour/data-models';

import { findOldCollections } from '../check-collection-names';
import { withDatabase } from '../database/with-database';
import { planIndexes, storedIndexes } from '../ensure-indexes';
import { readDocuments } from './count-reads';
import { readRemovedFile, type RemovedEntry } from './removed-file';
import { COLLECTION_PAIRS } from './switch-names';
import { compareCounts, countsBeforeSchema, type CountsBefore } from './verify-checks';

import type { Db } from 'mongodb';

const KEPT_MODELS = new Set(COLLECTION_PAIRS.map(({ model }) => model));

/** Each stored index of a kept model that is not as its schema declares it, and how many it lacks. */
const checkIndexes = async (db: Db): Promise<{ conflicts: string[]; missing: number }> => {
  const plans = await Promise.all(
    Object.entries(MODEL_DEFINITIONS)
      .filter(([model]) => KEPT_MODELS.has(model))
      .map(async ([, { collection, indexes }]) =>
        planIndexes(collection, indexes, await storedIndexes(db, collection))
      )
  );
  return {
    conflicts: plans.flatMap(({ conflicts }) => conflicts),
    missing: plans.reduce((sum, { create }) => sum + create.length, 0),
  };
};

const listed = (heading: string, items: readonly string[], fine: string): string[] =>
  items.length === 0
    ? [`${heading}: ${fine}`]
    : [`${heading}:`, ...items.map((item) => `  ${item}`)];

const verify = async (
  db: Db,
  before: CountsBefore,
  removed: readonly RemovedEntry[]
): Promise<boolean> => {
  const differences = compareCounts(before, removed, await readDocuments(db));
  const old = await findOldCollections(db);
  const { conflicts, missing } = await checkIndexes(db);
  console.info(
    [
      ...listed('Counts', differences, 'as expected'),
      ...listed('Old names left', old, 'none'),
      ...listed('Indexes that would be dropped', conflicts, 'none'),
      `Indexes the next deploy creates: ${missing}`,
    ].join('\n')
  );
  return differences.length === 0 && old.length === 0 && conflicts.length === 0;
};

/** `--before <path>` and an optional `--removed <path>`, or why they are refused. */
const parseOptions = (
  args: readonly string[]
): { before: string; removed: string | null } | string => {
  const valueOf = (flag: string): string | null => {
    const at = args.indexOf(flag);
    return at === -1 ? null : (args.at(at + 1) ?? null);
  };
  const before = valueOf('--before');
  const removed = valueOf('--removed');
  const expected = 2 + (removed === null ? 0 : 2);
  if (before === null || args.length !== expected) {
    return `Expected --before <saved count> [--removed <clean-up file>], got: ${args.join(' ')}`;
  }
  return { before, removed };
};

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const options = parseOptions(process.argv.slice(2));
  if (typeof options === 'string') {
    console.error(options);
    process.exitCode = 1;
  } else {
    withDatabase(async (db) => {
      const before = countsBeforeSchema.parse(JSON.parse(await readFile(options.before, 'utf8')));
      const removed = options.removed === null ? [] : await readRemovedFile(options.removed);
      if (!(await verify(db, before, removed))) process.exitCode = 1;
    }).catch((error: unknown) => {
      console.error(
        'The switch could not be verified:',
        error instanceof Error ? error.message : error
      );
      process.exitCode = 1;
    });
  }
}
