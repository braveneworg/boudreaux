/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type { RemovedEntry, StoredDocument } from './removed-file';
import type { Collection, Db, Document } from 'mongodb';

/** How many of each kind a run changed. */
export interface CleanupCounts {
  rows: number;
  fields: number;
  links: number;
  collections: number;
}

const rowsOf = (db: Db, collection: string): Collection<StoredDocument> =>
  db.collection<StoredDocument>(collection);

type Entry<K extends RemovedEntry['kind']> = Extract<RemovedEntry, { kind: K }>;

const entriesOf = <K extends RemovedEntry['kind']>(
  entries: readonly RemovedEntry[],
  kind: K
): Array<Entry<K>> =>
  // Safe: the filter keeps exactly the entries of `kind`.
  entries.filter((entry) => entry.kind === kind) as Array<Entry<K>>;

const byCollection = <T extends { collection: string }>(
  entries: readonly T[]
): Map<string, T[]> => {
  const grouped = new Map<string, T[]>();
  for (const entry of entries)
    grouped.set(entry.collection, [...(grouped.get(entry.collection) ?? []), entry]);
  return grouped;
};

/**
 * Remove what a clean-up plan lists: rows deleted, unknown fields unset,
 * links set to null, retired collections dropped. Purchases listed as kept
 * are left alone. Written to the removed file first, by the caller. Running
 * it again on the same entries changes nothing more.
 */
export const applyRemovals = async (
  db: Db,
  entries: readonly RemovedEntry[]
): Promise<CleanupCounts> => {
  const dropped = new Set(entriesOf(entries, 'dropped').map(({ collection }) => collection));
  const rows = entriesOf(entries, 'row').filter(({ collection }) => !dropped.has(collection));
  for (const [collection, removed] of byCollection(rows)) {
    await rowsOf(db, collection).deleteMany({
      _id: { $in: removed.map(({ document }) => document._id) },
    });
  }
  for (const { collection, id, field } of entriesOf(entries, 'field')) {
    await rowsOf(db, collection).updateOne({ _id: id }, { $unset: { [field]: '' } });
  }
  for (const { collection, id, field } of entriesOf(entries, 'link')) {
    await rowsOf(db, collection).updateOne({ _id: id }, { $set: { [field]: null } });
  }
  const existing = new Set(
    (await db.listCollections({}, { nameOnly: true }).toArray()).map(({ name }) => name)
  );
  for (const collection of dropped) {
    if (existing.has(collection)) await rowsOf(db, collection).drop();
  }
  return {
    rows: entriesOf(entries, 'row').length,
    fields: entriesOf(entries, 'field').length,
    links: entriesOf(entries, 'link').length,
    collections: dropped.size,
  };
};

const restoreCollections = async (db: Db, entries: readonly RemovedEntry[]): Promise<number> => {
  const existing = new Set(
    (await db.listCollections({}, { nameOnly: true }).toArray()).map(({ name }) => name)
  );
  let made = 0;
  for (const { collection, indexes } of entriesOf(entries, 'dropped')) {
    if (existing.has(collection)) continue;
    await db.createCollection(collection);
    // Safe: each was read from `indexes()`, so it has the key and name createIndexes needs.
    if (indexes.length > 0)
      await rowsOf(db, collection).createIndexes(indexes as Array<Document & { key: Document }>);
    made += 1;
  }
  return made;
};

const restoreRows = async (db: Db, entries: readonly RemovedEntry[]): Promise<number> => {
  let inserted = 0;
  for (const [collection, rows] of byCollection(entriesOf(entries, 'row'))) {
    const ids = rows.map(({ document }) => document._id);
    const present = await rowsOf(db, collection)
      .find({ _id: { $in: ids } }, { projection: { _id: 1 } })
      .toArray();
    const there = new Set(present.map(({ _id }) => JSON.stringify(_id)));
    const missing = rows
      .map(({ document }) => document)
      .filter(({ _id }) => !there.has(JSON.stringify(_id)));
    if (missing.length > 0) await rowsOf(db, collection).insertMany(missing);
    inserted += missing.length;
  }
  return inserted;
};

/**
 * Put back what a clean-up removed, from its file: the way back after a
 * clean-up. Only what is missing is put back (a field only where it is unset,
 * a link only where it is null), so a second run changes nothing.
 */
export const restoreRemoved = async (
  db: Db,
  entries: readonly RemovedEntry[]
): Promise<CleanupCounts> => {
  const collections = await restoreCollections(db, entries);
  const rows = await restoreRows(db, entries);
  let fields = 0;
  for (const { collection, id, field, value } of entriesOf(entries, 'field')) {
    const { modifiedCount } = await rowsOf(db, collection).updateOne(
      { _id: id, [field]: { $exists: false } },
      { $set: { [field]: value } }
    );
    fields += modifiedCount;
  }
  let links = 0;
  for (const { collection, id, field, value } of entriesOf(entries, 'link')) {
    const { modifiedCount } = await rowsOf(db, collection).updateOne(
      { _id: id, [field]: null },
      { $set: { [field]: value } }
    );
    links += modifiedCount;
  }
  return { rows, fields, links, collections };
};
