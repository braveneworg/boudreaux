/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { Double, Int32, Long, ObjectId } from 'mongodb';

import { readRemovedFile, writeRemovedFile, type RemovedEntry } from './removed-file';

let folder: string;

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'removed-file-'));
});

afterEach(() => {
  rmSync(folder, { recursive: true, force: true });
});

const ENTRIES: RemovedEntry[] = [
  {
    kind: 'row',
    collection: 'sessions',
    document: {
      _id: new ObjectId('64b7f0c2a1b2c3d4e5f60718'),
      at: new Date(0),
      amountPaid: Long.fromNumber(700),
      count: new Int32(3),
      share: new Double(1),
    },
  },
  { kind: 'field', collection: 'users', id: 'u1', field: 'legacy', value: 'x' },
  {
    kind: 'link',
    collection: 'urls',
    id: new ObjectId('64b7f0c2a1b2c3d4e5f60719'),
    field: 'releaseId',
    value: new ObjectId('64b7f0c2a1b2c3d4e5f6071a'),
  },
  {
    kind: 'dropped',
    collection: 'Genre',
    indexes: [{ key: { name: new Int32(1) }, name: 'Genre_name_key', unique: true }],
  },
  { kind: 'kept', collection: 'releasePurchases', id: 'p1' },
];

describe('the removed file', () => {
  // A 64-bit amount read back as a plain number would be stored as a double.
  it('reads back what was written, with every stored type intact', async () => {
    const path = join(folder, 'removed.jsonl.gz');

    await writeRemovedFile(path, ENTRIES, '/nowhere');

    await expect(readRemovedFile(path)).resolves.toEqual(ENTRIES);
  });

  it('writes an empty file when nothing was removed', async () => {
    const path = join(folder, 'removed.jsonl.gz');

    await writeRemovedFile(path, [], '/nowhere');

    await expect(readRemovedFile(path)).resolves.toEqual([]);
  });

  it('never writes over a file that is there', async () => {
    const path = join(folder, 'removed.jsonl.gz');
    writeFileSync(path, 'earlier');

    await expect(writeRemovedFile(path, ENTRIES, '/nowhere')).rejects.toThrow('already exists');
  });

  // It holds members' personal data: it must never be committed.
  it('refuses a path inside the repository', async () => {
    const path = join(folder, 'repo', 'removed.jsonl.gz');

    await expect(writeRemovedFile(path, ENTRIES, join(folder, 'repo'))).rejects.toThrow(
      'outside the repository'
    );
    expect(existsSync(path)).toBe(false);
  });
});
