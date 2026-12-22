/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
/*
 * The file `clean-up` writes before it removes anything, and
 * `restore-removed` reads: one line of MongoDB's canonical extended JSON per
 * entry, gzip'd, so ObjectIds, dates and 64-bit numbers come back as stored.
 * It holds members' personal data: it lives outside the repository, beside
 * the backup, and is never written over.
 */
import { existsSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { isAbsolute, relative, resolve } from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';

import { BSON, type Document, type ObjectId } from 'mongodb';

// The driver exports BSON's extended JSON only through its namespace.
const { EJSON } = BSON;

/** A stored id: an ObjectId, or the string a library chose. */
export type StoredId = ObjectId | string;

/** A document as stored, with its id. */
export interface StoredDocument extends Document {
  _id: StoredId;
}

export type RemovedEntry =
  /** A whole document removed from `collection`. */
  | { kind: 'row'; collection: string; document: StoredDocument }
  /** A field no schema names, unset from one document. */
  | { kind: 'field'; collection: string; id: StoredId; field: string; value: unknown }
  /** A link to a parent that is not stored, set to null as its delete rule says. */
  | { kind: 'link'; collection: string; id: StoredId; field: string; value: unknown }
  /** A retired collection dropped, with its indexes but `_id_`; its documents are `row` entries. */
  | { kind: 'dropped'; collection: string; indexes: Document[] }
  /** An orphaned purchase, listed and never removed. */
  | { kind: 'kept'; collection: string; id: StoredId };

const insideOf = (folder: string, path: string): boolean => {
  const between = relative(resolve(folder), resolve(path));
  return between === '' || (!between.startsWith('..') && !isAbsolute(between));
};

/**
 * Write every entry to `path`, which must not exist and must lie outside
 * `repository`.
 *
 * @throws When the path is inside the repository or already exists.
 */
export const writeRemovedFile = async (
  path: string,
  entries: readonly RemovedEntry[],
  repository: string
): Promise<void> => {
  if (insideOf(repository, path)) {
    throw new Error(
      'The removed file must be written outside the repository: it holds personal data'
    );
  }
  if (existsSync(path)) throw new Error(`${path} already exists; name a new file`);
  const lines = entries.map((entry) => EJSON.stringify(entry, { relaxed: false })).join('\n');
  await writeFile(path, gzipSync(lines), { flag: 'wx', mode: 0o600 });
};

/** Every entry of a file `writeRemovedFile` wrote, in order. */
export const readRemovedFile = async (path: string): Promise<RemovedEntry[]> => {
  const text = gunzipSync(await readFile(path)).toString('utf8');
  // Safe: the file is one this tool wrote, one canonical entry per line.
  return text === ''
    ? []
    : text.split('\n').map((line) => EJSON.parse(line, { relaxed: false }) as RemovedEntry);
};
