/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
/*
 * Checks the switch (#984; the plan in
 * docs/auto-generated/2026-12-21-mongoose-switch-plan.md): each new name
 * holds what `switch:count --save` saw before, less the rows the clean-up
 * file lists; the collections left alone are unchanged; no old name is
 * left, so the deploy's name guard passes; no retired collection is left;
 * and no stored index would have to be dropped. Exits 1 on any difference, naming it. It only reads.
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
import {
  compareCounts,
  countsBeforeSchema,
  retiredLeftIn,
  verifyReportOf,
  type CountsBefore,
  type SwitchFindings,
} from './verify-checks';

import type { Db } from 'mongodb';

/** Each stored index that is not as its schema declares it, and how many declared ones are not stored. */
const checkIndexes = async (
  db: Db
): Promise<Pick<SwitchFindings, 'indexConflicts' | 'indexesMissing'>> => {
  const plans = await Promise.all(
    Object.values(MODEL_DEFINITIONS).map(async ({ collection, indexes }) =>
      planIndexes(collection, indexes, await storedIndexes(db, collection))
    )
  );
  return {
    indexConflicts: plans.flatMap(({ conflicts }) => conflicts),
    indexesMissing: plans.reduce((sum, { create }) => sum + create.length, 0),
  };
};

/** Everything `verify` checks, read from `db`; it only reads. */
const checkSwitch = async (
  db: Db,
  before: CountsBefore,
  removed: readonly RemovedEntry[]
): Promise<SwitchFindings> => {
  const documents = await readDocuments(db);
  return {
    differences: compareCounts(before, removed, documents),
    oldNames: await findOldCollections(db),
    retiredLeft: retiredLeftIn(documents),
    ...(await checkIndexes(db)),
  };
};

/** The files `verify` reads. */
interface VerifyOptions {
  before: string;
  removed: string | null;
}

/** `--before <path>` and an optional `--removed <path>`, or why they are refused. */
const parseOptions = (args: readonly string[]): VerifyOptions | string => {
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
      const { passed, lines } = verifyReportOf(await checkSwitch(db, before, removed));
      console.info(lines.join('\n'));
      if (!passed) process.exitCode = 1;
    }).catch((error: unknown) => {
      console.error(
        'The switch could not be verified:',
        error instanceof Error ? error.message : error
      );
      process.exitCode = 1;
    });
  }
}
