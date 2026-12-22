/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { isPresent } from '@/lib/repositories/_internal/filter-kit';

import type { Db, Document } from 'mongodb';

/** Numbers keep their stored type: a 64-bit amount must not come back a double. */
export const AS_STORED = { promoteValues: false } as const;

/** Where a looked-up parent is held while a pipeline runs; no stored field has the name. */
const PARENT = '__switchParent';

/** Stages that keep the rows whose `field` is set and names no document of `parent`. */
export const missingParentStages = (field: string, parent: string): Document[] => [
  { $match: isPresent(field) },
  { $lookup: { from: parent, localField: field, foreignField: '_id', as: PARENT } },
  { $match: { [PARENT]: { $size: 0 } } },
  { $project: { [PARENT]: 0 } },
];

/** The names of the collections `db` holds. */
export const collectionNames = async (db: Db): Promise<Set<string>> =>
  new Set((await db.listCollections({}, { nameOnly: true }).toArray()).map(({ name }) => name));
