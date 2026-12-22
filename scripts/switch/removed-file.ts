/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
/*
 * The file `clean-up` writes before it removes anything, and
 * `restore-removed` reads: one line of MongoDB's canonical extended JSON per
 * entry, gzip'd, so ObjectIds, dates and 64-bit numbers come back as stored.
 * It holds members' personal data: it lives outside every git checkout,
 * beside the backup, and is never written over.
 */
import { existsSync, realpathSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';

import { BSON, ObjectId, type Document } from 'mongodb';
import { z } from 'zod';

// The driver exports BSON's extended JSON only through its namespace.
const { EJSON } = BSON;

/** A stored id: an ObjectId, or the string a library chose. */
const storedId = z.union([z.instanceof(ObjectId), z.string()]);
export type StoredId = z.infer<typeof storedId>;

/** A document as stored, with its id. */
export interface StoredDocument extends Document {
  _id: StoredId;
}

const collection = z.string().min(1);
/** A field set to a value; the value is whatever was stored. */
const changedField = { collection, id: storedId, field: z.string().min(1), value: z.unknown() };

const removedEntrySchema = z.discriminatedUnion('kind', [
  /** A whole document removed from `collection`. */
  z.object({ kind: z.literal('row'), collection, document: z.looseObject({ _id: storedId }) }),
  /** A field no schema names, unset from one document. */
  z.object({ kind: z.literal('field'), ...changedField }),
  /** A link to a parent that is not stored, set to null as its delete rule says. */
  z.object({ kind: z.literal('link'), ...changedField }),
  /** A retired collection dropped, with its indexes but `_id_`; its documents are `row` entries. */
  z.object({
    kind: z.literal('dropped'),
    collection,
    indexes: z.array(z.record(z.string(), z.unknown())),
  }),
  /** An orphaned purchase, listed and never removed. */
  z.object({ kind: z.literal('kept'), collection, id: storedId }),
]);

export type RemovedEntry = z.infer<typeof removedEntrySchema>;

/** The nearest folder of `path` that exists, with every link in it followed. */
const realFolderOf = (path: string): string => {
  let folder = dirname(resolve(path));
  while (!existsSync(folder) && dirname(folder) !== folder) folder = dirname(folder);
  return realpathSync(folder);
};

/** True when `path` would lie in a git checkout or worktree (a `.git` folder or file above it). */
const insideACheckout = (path: string): boolean => {
  for (let folder = realFolderOf(path); ; folder = dirname(folder)) {
    if (existsSync(join(folder, '.git'))) return true;
    if (dirname(folder) === folder) return false;
  }
};

const ALREADY_EXISTS = 'EEXIST';

/**
 * Write every entry to `path`, which must not exist and must lie outside
 * every git checkout, links followed.
 *
 * @throws When the path is inside a checkout or already exists.
 */
export const writeRemovedFile = async (
  path: string,
  entries: readonly RemovedEntry[]
): Promise<void> => {
  if (insideACheckout(path)) {
    throw new Error(
      'The removed file must be written outside any git checkout: it holds personal data'
    );
  }
  const lines = entries.map((entry) => EJSON.stringify(entry, { relaxed: false })).join('\n');
  try {
    await writeFile(path, gzipSync(lines), { flag: 'wx', mode: 0o600 });
  } catch (error) {
    if (Reflect.get(Object(error), 'code') === ALREADY_EXISTS) {
      throw new Error(`${path} already exists; name a new file`, { cause: error });
    }
    throw error;
  }
};

/**
 * Every entry of a file `writeRemovedFile` wrote, in order.
 *
 * @throws When a line is not an entry: the path may name any file.
 */
export const readRemovedFile = async (path: string): Promise<RemovedEntry[]> => {
  const text = gunzipSync(await readFile(path)).toString('utf8');
  return text === ''
    ? []
    : text
        .split('\n')
        .map((line) => removedEntrySchema.parse(EJSON.parse(line, { relaxed: false })));
};
