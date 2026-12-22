/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { MongoClient, ObjectId, type Db } from 'mongodb';

import { requireContractDatabaseUrl } from '@/test-utils/contract-db/contract-database';

import { readRemovedFile } from './removed-file';

// Contract: switch:clean-up and switch:restore-removed, run as the owner
// runs them. Each case has a database and a folder of its own, removed
// after it. Runs only under `pnpm run test:db`.

const SCRIPT_MS = 30_000;

let client: MongoClient;
let db: Db;
let url: string;
let folder: string;

beforeEach(async () => {
  const ownUrl = new URL(requireContractDatabaseUrl());
  ownUrl.pathname = `/boudreaux-cleanup-cli-${randomUUID()}`;
  url = ownUrl.toString();
  client = new MongoClient(url);
  db = client.db();
  folder = mkdtempSync(join(tmpdir(), 'switch-clean-up-'));
  await db.collection('sessions').insertOne({ userId: new ObjectId(), token: 'member-token' });
});

afterEach(async () => {
  // Only ever this case's own database and folder.
  await db.dropDatabase();
  await client.close();
  rmSync(folder, { recursive: true, force: true });
});

const run = (...args: string[]): { status: number | null; stdout: string; stderr: string } => {
  const { status, stdout, stderr } = spawnSync(
    'node_modules/.bin/tsx',
    ['scripts/switch/clean-up.ts', ...args],
    {
      env: { NODE_ENV: 'test', PATH: process.env.PATH, DATABASE_URL: url },
      encoding: 'utf8',
    }
  );
  return { status, stdout, stderr };
};

const sessions = (): Promise<number> => db.collection('sessions').countDocuments();

describe('switch:clean-up (Docker Mongo contract)', () => {
  it(
    'changes nothing and writes no file on a dry run',
    async () => {
      const { status, stdout } = run();

      expect([status, await sessions(), stdout]).toEqual([
        0,
        1,
        expect.stringContaining('Rows: 1'),
      ]);
    },
    SCRIPT_MS
  );

  it(
    'refuses --apply without a file, before it changes anything',
    async () => {
      const { status, stderr } = run('--apply');

      expect([status, stderr, await sessions()]).toEqual([1, expect.stringContaining('--file'), 1]);
    },
    SCRIPT_MS
  );

  it(
    'writes the file, then removes, printing no stored value',
    async () => {
      const file = join(folder, 'removed.jsonl.gz');

      const { status, stdout } = run('--apply', '--file', file);

      expect([status, await sessions(), (await readRemovedFile(file)).length]).toEqual([0, 0, 1]);
      expect(stdout).not.toContain('member-token');
    },
    SCRIPT_MS
  );

  it(
    'writes an empty file on a second run',
    async () => {
      run('--apply', '--file', join(folder, 'first.jsonl.gz'));

      const { status } = run('--apply', '--file', join(folder, 'second.jsonl.gz'));

      expect([status, await readRemovedFile(join(folder, 'second.jsonl.gz'))]).toEqual([0, []]);
    },
    SCRIPT_MS
  );

  it(
    'removes nothing when the file cannot be written inside the repository',
    async () => {
      const file = join(process.cwd(), 'removed.jsonl.gz');

      const { status } = run('--apply', '--file', file);

      expect([status, await sessions(), existsSync(file)]).toEqual([1, 1, false]);
    },
    SCRIPT_MS
  );
});

describe('switch:restore-removed (Docker Mongo contract)', () => {
  it(
    'puts back what the file holds only with --apply',
    async () => {
      const file = join(folder, 'removed.jsonl.gz');
      run('--apply', '--file', file);

      const dry = run('restore-removed', '--file', file);
      const afterDry = await sessions();
      const applied = run('restore-removed', '--file', file, '--apply');

      expect([dry.status, afterDry, applied.status, await sessions()]).toEqual([0, 0, 0, 1]);
    },
    SCRIPT_MS
  );

  it(
    'refuses without a file',
    () => {
      expect(run('restore-removed', '--apply').status).toBe(1);
    },
    SCRIPT_MS
  );

  it(
    'refuses an argument it does not know',
    () => {
      const { status, stderr } = run('--aply');

      expect([status, stderr]).toEqual([1, expect.stringContaining('Unknown argument: --aply')]);
    },
    SCRIPT_MS
  );
});
