/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { countOrphans } from './count-reads';
import { RETIRED, type StoredName } from './switch-names';

import type { CleanupPlan } from './cleanup-plan';
import type { RemovedEntry } from './removed-file';
import type { Db } from 'mongodb';

/** Numbers keep their stored type: a 64-bit amount must not come back a double. */
const AS_STORED = { promoteValues: false } as const;

/**
 * The retired collections to drop, under either name, with their documents
 * and indexes for the removed file; and those kept because rows still link
 * to them.
 */
export const planRetired = async (
  db: Db,
  documents: ReadonlyMap<string, number>,
  storedName: StoredName
): Promise<CleanupPlan> => {
  const plans = await Promise.all(
    RETIRED.map(async ({ oldName, newName, links }) => {
      const names = [oldName, newName].filter((name) => documents.has(name));
      const linkCounts = await Promise.all(
        links.map(async ({ model, field }) => {
          const name = storedName(model);
          return name ? countOrphans(db, name, field, null) : 0;
        })
      );
      const linking = linkCounts.reduce((sum, count) => sum + count, 0);
      if (linking > 0)
        return {
          entries: [],
          keptRetired: names.map((collection) => ({ collection, links: linking })),
        };
      const rows = await Promise.all(
        names.map(async (collection) =>
          (await db.collection(collection).find({}, AS_STORED).toArray()).map(
            (document): RemovedEntry => ({ kind: 'row', collection, document })
          )
        )
      );
      const dropped = await Promise.all(
        names.map(async (collection): Promise<RemovedEntry> => ({
          kind: 'dropped',
          collection,
          indexes: (await db.collection(collection).indexes()).filter(
            ({ name }) => name !== '_id_'
          ),
        }))
      );
      return {
        entries: [...dropped, ...rows.flat()],
        keptRetired: [],
      };
    })
  );
  return {
    entries: plans.flatMap(({ entries }) => entries),
    keptRetired: plans.flatMap(({ keptRetired }) => keptRetired),
  };
};
