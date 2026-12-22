/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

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

    await writeRemovedFile(path, ENTRIES);

    await expect(readRemovedFile(path)).resolves.toEqual(ENTRIES);
  });

  it('writes an empty file when nothing was removed', async () => {
    const path = join(folder, 'removed.jsonl.gz');

    await writeRemovedFile(path, []);

    await expect(readRemovedFile(path)).resolves.toEqual([]);
  });

  it('never writes over a file that is there', async () => {
    const path = join(folder, 'removed.jsonl.gz');
    writeFileSync(path, 'earlier');

    await expect(writeRemovedFile(path, ENTRIES)).rejects.toThrow('already exists');
  });

  // It holds members' personal data: it must never land where it can be committed.
  it('refuses a path anywhere inside a git checkout', async () => {
    mkdirSync(join(folder, 'checkout', '.git'), { recursive: true });
    mkdirSync(join(folder, 'checkout', 'nested'));
    const path = join(folder, 'checkout', 'nested', 'removed.jsonl.gz');

    await expect(writeRemovedFile(path, ENTRIES)).rejects.toThrow('outside any git checkout');
    expect(existsSync(path)).toBe(false);
  });

  // A worktree holds a `.git` file, not a folder.
  it('refuses a path inside a worktree', async () => {
    mkdirSync(join(folder, 'worktree'));
    writeFileSync(join(folder, 'worktree', '.git'), 'gitdir: elsewhere\n');
    const path = join(folder, 'worktree', 'removed.jsonl.gz');

    await expect(writeRemovedFile(path, ENTRIES)).rejects.toThrow('outside any git checkout');
  });

  it('refuses a path that reaches a checkout through a link', async () => {
    mkdirSync(join(folder, 'checkout', '.git'), { recursive: true });
    symlinkSync(join(folder, 'checkout'), join(folder, 'shortcut'));
    const path = join(folder, 'shortcut', 'removed.jsonl.gz');

    await expect(writeRemovedFile(path, ENTRIES)).rejects.toThrow('outside any git checkout');
  });

  it('refuses to read a line that is not an entry', async () => {
    const path = join(folder, 'removed.jsonl.gz');
    writeFileSync(path, gzipSync('{"kind":"row","collection":"sessions"}'));

    await expect(readRemovedFile(path)).rejects.toThrow();
  });
});
