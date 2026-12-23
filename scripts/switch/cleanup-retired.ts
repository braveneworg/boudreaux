/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { isPresent } from '@/lib/repositories/_internal/filter-kit';

import { AS_STORED } from './stored-reads';
import { PRISMA_LEFTOVERS, RETIRED, type RetiredLink, type StoredName } from './switch-names';

import type { RemovedEntry, StoredDocument } from './removed-file';
import type { Db } from 'mongodb';

/** The links a drop clears: each row whose optional link names the dropped collection. */
const clearedLinks = async (
  db: Db,
  links: readonly RetiredLink[],
  storedName: StoredName
): Promise<RemovedEntry[]> => {
  const perLink = await Promise.all(
    links
      .filter(({ onDrop }) => onDrop === 'set null')
      .map(async ({ model, field }) => {
        const collection = storedName(model);
        if (!collection) return [];
        const rows = await db
          .collection<StoredDocument>(collection)
          .find(isPresent(field), AS_STORED)
          .toArray();
        return rows.map((row): RemovedEntry => ({
          kind: 'link',
          collection,
          id: row._id,
          field,
          value: Reflect.get(row, field),
        }));
      })
  );
  return perLink.flat();
};

/** One stored collection's drop: its indexes but `_id_`, then each of its documents. */
const dropOf = async (db: Db, collection: string): Promise<RemovedEntry[]> => {
  const indexes = (await db.collection(collection).indexes()).filter(({ name }) => name !== '_id_');
  const documents = await db.collection<StoredDocument>(collection).find({}, AS_STORED).toArray();
  return [
    { kind: 'dropped', collection, indexes },
    ...documents.map((document): RemovedEntry => ({ kind: 'row', collection, document })),
  ];
};

/**
 * The retired collections to drop, under either name, with their documents
 * and indexes for the removed file, and the optional links to them, set to
 * null. Nothing reads them, so they go even while rows link to them (the
 * owner's decision, 2026-12-21); a required link is left as it is. The
 * collections Prisma left behind go the same way, with nothing linking to them.
 */
export const planRetired = async (
  db: Db,
  documents: ReadonlyMap<string, number>,
  storedName: StoredName
): Promise<RemovedEntry[]> => {
  const plans = await Promise.all(
    RETIRED.map(async ({ oldName, newName, links }) => {
      const names = [oldName, newName].filter((name) => documents.has(name));
      if (names.length === 0) return [];
      const drops = await Promise.all(names.map((collection) => dropOf(db, collection)));
      return [...drops.flat(), ...(await clearedLinks(db, links, storedName))];
    })
  );
  const leftovers = await Promise.all(
    PRISMA_LEFTOVERS.filter((name) => documents.has(name)).map((name) => dropOf(db, name))
  );
  return [...plans.flat(), ...leftovers.flat()];
};
