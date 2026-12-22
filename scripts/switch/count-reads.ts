/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { DELETE_RULES, type DeleteRuleKind } from '@fakefour/data-models';

import { COLLECTION_PAIRS, COUNTED_ONLY, RETIRED, storedNameOf } from './switch-names';

import type { Db } from 'mongodb';

/** A collection's documents under a name, or null when it does not exist. */
type Documents = number | null;

export interface CountReport {
  collections: Array<{
    model: string;
    oldName: string;
    newName: string;
    old: Documents;
    new: Documents;
  }>;
  /** Per relation, the rows that link to a parent that is not stored; none listed with no rows. */
  orphans: Array<{
    parent: string;
    child: string;
    field: string;
    rule: DeleteRuleKind;
    rows: number;
  }>;
  unknownFields: Array<{ collection: string; field: string; documents: number }>;
  retired: Array<{
    oldName: string;
    newName: string;
    old: Documents;
    new: Documents;
    links: Array<{ model: string; field: string; rows: number }>;
  }>;
  countedOnly: Array<{ name: string; documents: Documents }>;
  /** Collections none of the lists names. */
  unlisted: Array<{ name: string; documents: number }>;
}

const PAIRS = new Map(COLLECTION_PAIRS.map((pair) => [pair.model, pair]));
const RETIRED_MODELS = new Set(RETIRED.map(({ model }) => model));

/** Every collection's name and its document count. */
export const readDocuments = async (db: Db): Promise<Map<string, number>> => {
  const collections = await db.listCollections({}, { nameOnly: true }).toArray();
  const counted = await Promise.all(
    collections.map(async ({ name }) => [name, await db.collection(name).countDocuments()] as const)
  );
  return new Map(counted);
};

const linked = (field: string): Record<string, unknown> => ({ [field]: { $ne: null } });

/** Rows of `child` whose `field` names no document of `parent` (every linked row when there is no parent). */
const countOrphans = async (
  db: Db,
  child: string,
  field: string,
  parent: string | null
): Promise<number> => {
  if (parent === null) return db.collection(child).countDocuments(linked(field));
  const [result] = await db
    .collection(child)
    .aggregate<{ rows: number }>([
      { $match: linked(field) },
      { $lookup: { from: parent, localField: field, foreignField: '_id', as: 'parent' } },
      { $match: { parent: { $size: 0 } } },
      { $count: 'rows' },
    ])
    .toArray();
  return result?.rows ?? 0;
};

const countUnknownFields = async (
  db: Db,
  collection: string,
  fields: readonly string[]
): Promise<CountReport['unknownFields']> => {
  const found = await db
    .collection(collection)
    .aggregate<{ _id: string; documents: number }>([
      { $project: { field: { $map: { input: { $objectToArray: '$$ROOT' }, in: '$$this.k' } } } },
      { $unwind: '$field' },
      { $match: { field: { $nin: fields } } },
      { $group: { _id: '$field', documents: { $sum: 1 } } },
      { $sort: { _id: 1 } },
    ])
    .toArray();
  return found.map(({ _id, documents }) => ({ collection, field: _id, documents }));
};

/**
 * Everything `count` prints: documents per name, orphaned rows, fields no
 * schema names, the retired and the left-alone collections. Reads only.
 */
export const readCountReport = async (db: Db): Promise<CountReport> => {
  const documents = await readDocuments(db);
  const documentsOf = (name: string): Documents => documents.get(name) ?? null;
  const storedName = (model: string): string | null => {
    const pair = PAIRS.get(model);
    return pair ? storedNameOf(pair, documents) : null;
  };

  const rules = DELETE_RULES.filter(
    ({ parent, child }) => !RETIRED_MODELS.has(parent) && !RETIRED_MODELS.has(child)
  );
  const orphans = await Promise.all(
    rules.map(async ({ parent, child, field, rule }) => {
      const childName = storedName(child);
      const rows = childName ? await countOrphans(db, childName, field, storedName(parent)) : 0;
      return { parent, child, field, rule, rows };
    })
  );

  const unknownFields = await Promise.all(
    COLLECTION_PAIRS.map(async (pair) => {
      const name = storedNameOf(pair, documents);
      return name ? countUnknownFields(db, name, pair.fields) : [];
    })
  );

  const retired = await Promise.all(
    RETIRED.map(async ({ oldName, newName, links }) => ({
      oldName,
      newName,
      old: documentsOf(oldName),
      new: documentsOf(newName),
      links: await Promise.all(
        links.map(async ({ model, field }) => {
          const name = storedName(model);
          return { model, field, rows: name ? await countOrphans(db, name, field, null) : 0 };
        })
      ),
    }))
  );

  const listed = new Set([
    ...COLLECTION_PAIRS.flatMap(({ oldName, newName }) => [oldName, newName]),
    ...RETIRED.flatMap(({ oldName, newName }) => [oldName, newName]),
    ...COUNTED_ONLY,
  ]);

  return {
    collections: COLLECTION_PAIRS.map(({ model, oldName, newName }) => ({
      model,
      oldName,
      newName,
      old: documentsOf(oldName),
      new: documentsOf(newName),
    })),
    orphans: orphans.filter(({ rows }) => rows > 0),
    unknownFields: unknownFields.flat(),
    retired,
    countedOnly: COUNTED_ONLY.map((name) => ({ name, documents: documentsOf(name) })),
    unlisted: [...documents]
      .filter(([name]) => !listed.has(name))
      .map(([name, count]) => ({ name, documents: count }))
      .sort((a, b) => a.name.localeCompare(b.name)),
  };
};
