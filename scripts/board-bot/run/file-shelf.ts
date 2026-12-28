/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { createHash } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';

/** Where a Docker run keeps what it uploads: a folder git does not see. */
export const SHELF_FOLDER = '.next/board-bot-files';

/** One stored file. */
export interface ShelfFile {
  type: string;
  body: Buffer;
}

/** Files by name, kept in a folder so that a later run still has them. */
export interface FileShelf {
  put: (name: string, file: ShelfFile) => Promise<void>;
  /** The file, or null when there is none by that name. */
  get: (name: string) => Promise<ShelfFile | null>;
  /** Removes the file; nothing happens when there is none. */
  remove: (name: string) => Promise<void>;
}

/** Whether an error says that there is no such file or folder. */
export const isMissing = (error: unknown): boolean =>
  typeof error === 'object' && error !== null && 'code' in error && error.code === 'ENOENT';

export const fileShelf = (folder: string): FileShelf => {
  // A name comes from a request's address: hashed, it cannot lead out of the folder.
  const placeOf = (name: string): string =>
    path.join(folder, createHash('sha256').update(name).digest('hex'));

  return {
    put: async (name, { type, body }) => {
      await mkdir(folder, { recursive: true });
      await writeFile(`${placeOf(name)}.type`, type);
      await writeFile(placeOf(name), body);
    },
    get: async (name) => {
      try {
        const [type, body] = await Promise.all([
          readFile(`${placeOf(name)}.type`, 'utf8'),
          readFile(placeOf(name)),
        ]);
        return { type, body };
      } catch (error) {
        if (isMissing(error)) return null;
        throw error;
      }
    },
    remove: async (name) => {
      await rm(placeOf(name), { force: true });
      await rm(`${placeOf(name)}.type`, { force: true });
    },
  };
};
