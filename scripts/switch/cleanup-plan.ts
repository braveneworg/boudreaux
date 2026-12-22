/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { DELETE_RULES, type DeleteRule } from '@fakefour/data-models';

import { planRetired } from './cleanup-retired';
import { countUnknownFields, readDocuments } from './count-reads';
import { COLLECTION_PAIRS, storedNameOf, type StoredName } from './switch-names';

import type { RemovedEntry, StoredDocument } from './removed-file';
import type { Db } from 'mongodb';

export interface CleanupPlan {
  /** Everything the clean-up removes or clears, with its content, and the purchases it keeps. */
  entries: RemovedEntry[];
  /** Retired collections kept because rows still link to them. */
  keptRetired: Array<{ collection: string; links: number }>;
}

/** The model whose orphaned rows are listed, never removed (#984). */
const KEPT_CHILD = 'releasePurchase';
/** Numbers keep their stored type: a 64-bit amount must not come back a double. */
const AS_STORED = { promoteValues: false } as const;
const PARENT = '__switchParent';

const keyOf = (id: unknown): string => JSON.stringify(id);

/** Where one relation's orphans are read: the child's collection, its link, the parent's collection. */
interface Relation {
  child: string;
  field: string;
  parent: string | null;
}

/** What the walk down the delete rules has found so far. */
interface Walk {
  removed: Map<string, Map<string, StoredDocument>>;
  recorded: Map<string, RemovedEntry>;
}

/**
 * Rows of `child` whose `field` names a parent that is not stored, or one
 * this clean-up removes (`removedIds`).
 */
const orphansOf = async (
  db: Db,
  { child, field, parent }: Relation,
  removedIds: unknown[]
): Promise<StoredDocument[]> => {
  const linked = { [field]: { $ne: null } };
  const missing = parent
    ? await db
        .collection<StoredDocument>(child)
        .aggregate<StoredDocument>(
          [
            { $match: linked },
            { $lookup: { from: parent, localField: field, foreignField: '_id', as: PARENT } },
            { $match: { [PARENT]: { $size: 0 } } },
            { $project: { [PARENT]: 0 } },
          ],
          AS_STORED
        )
        .toArray()
    : await db.collection<StoredDocument>(child).find(linked, AS_STORED).toArray();
  const below =
    removedIds.length > 0
      ? await db
          .collection<StoredDocument>(child)
          .find({ [field]: { $in: removedIds } }, AS_STORED)
          .toArray()
      : [];
  return [...missing, ...below];
};

/** Record what an orphaned row's delete rule asks for; true when it is a row to remove not seen before. */
const record = (
  { removed, recorded }: Walk,
  { child, field, rule }: DeleteRule,
  collection: string,
  row: StoredDocument
): boolean => {
  const key = keyOf([child, row._id]);
  if (rule === 'set null') {
    const value: unknown = Reflect.get(row, field);
    recorded.set(`${key}${field}`, { kind: 'link', collection, id: row._id, field, value });
    return false;
  }
  if (child === KEPT_CHILD) {
    recorded.set(key, { kind: 'kept', collection, id: row._id });
    return false;
  }
  const removedOfChild = removed.get(child) ?? new Map<string, StoredDocument>();
  if (removedOfChild.has(key)) return false;
  removed.set(child, removedOfChild.set(key, row));
  recorded.set(key, { kind: 'row', collection, document: row });
  return true;
};

/** One pass over the delete rules; true when it found a row to remove that was not known. */
const walkOnce = async (db: Db, walk: Walk, storedName: StoredName): Promise<boolean> => {
  let grew = false;
  for (const deleteRule of DELETE_RULES) {
    const child = storedName(deleteRule.child);
    if (!child) continue;
    const removedIds = [...(walk.removed.get(deleteRule.parent)?.values() ?? [])].map(
      ({ _id }) => _id
    );
    const relation = { child, field: deleteRule.field, parent: storedName(deleteRule.parent) };
    for (const row of await orphansOf(db, relation, removedIds)) {
      grew = record(walk, deleteRule, child, row) || grew;
    }
  }
  return grew;
};

/** Orphaned rows, followed down the delete rules until none is new; links cleared; purchases kept. */
const planOrphans = async (db: Db, storedName: StoredName): Promise<RemovedEntry[]> => {
  const walk: Walk = { removed: new Map(), recorded: new Map() };
  let grew = true;
  while (grew) grew = await walkOnce(db, walk, storedName);
  return [...walk.recorded.values()];
};

const planFields = async (
  db: Db,
  documents: ReadonlyMap<string, number>
): Promise<RemovedEntry[]> => {
  const perCollection = await Promise.all(
    COLLECTION_PAIRS.map(async (pair) => {
      const collection = storedNameOf(pair, documents);
      if (!collection) return [];
      const fields = (await countUnknownFields(db, collection, pair.fields)).map(
        ({ field }) => field
      );
      if (fields.length === 0) return [];
      const rows = await db
        .collection(collection)
        .find({ $or: fields.map((field) => ({ [field]: { $exists: true } })) }, AS_STORED)
        .toArray();
      return rows.flatMap((row) =>
        fields
          .filter((field) => field in row)
          .map((field): RemovedEntry => ({
            kind: 'field',
            collection,
            id: row._id,
            field,
            value: Reflect.get(row, field),
          }))
      );
    })
  );
  return perCollection.flat();
};

/**
 * Everything `clean-up` removes, read before it changes anything: orphaned
 * rows (and the rows below them), links to parents that are not stored,
 * fields no schema names, and the retired collections nothing links to.
 * Orphaned purchases are listed as kept. The chat's and submissions'
 * collections are never touched.
 */
export const planCleanup = async (db: Db): Promise<CleanupPlan> => {
  const documents = await readDocuments(db);
  const pairs = new Map(COLLECTION_PAIRS.map((pair) => [pair.model, pair]));
  const storedName = (model: string): string | null => {
    const pair = pairs.get(model);
    return pair ? storedNameOf(pair, documents) : null;
  };
  const retired = await planRetired(db, documents, storedName);
  return {
    entries: [
      ...(await planOrphans(db, storedName)),
      ...(await planFields(db, documents)),
      ...retired.entries,
    ],
    keptRetired: retired.keptRetired,
  };
};
