/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { dirname, join } from 'path';

import {
  findDatabaseWritingFiles,
  findMissingAskRules,
  matchesAskRule,
  requiredAskCommands,
} from './check-database-ask-rules';

const REPO_ROOT = join(__dirname, '..');

/** A throwaway project tree: relative path -> file contents. */
type Tree = Record<string, string>;

const DRIVER_WRITE =
  "import { MongoClient } from 'mongodb';\nawait db.collection('releases').updateMany({}, {});\n";
const DRIVER_READ =
  "import { MongoClient } from 'mongodb';\nawait db.collection('releases').find().toArray();\n";
const INDEX_WRITE =
  "import { withDatabase } from './database/with-database';\nawait db.collection('tags').createIndex({ name: 1 });\n";
const MONGOOSE_WRITE =
  "import { dataModel } from '@/lib/mongoose';\nawait dataModel('tag').insertMany([]);\n";
const TOOL_WRITE =
  "import { openDatabase } from './database/open-database';\nawait database.purge('tag', EVERY_ROW);\n";
const TOOL_READ =
  "import { openDatabase } from './database/open-database';\nawait database.find('tag', EVERY_ROW);\n";
const HASH_ONLY = "import { createHash } from 'crypto';\ncreateHash('sha256').update('x');\n";

const COMPLETE_RULES = [
  'Bash(pnpm run dev *)',
  'Bash(pnpm dev *)',
  'Bash(pnpm run db:indexes *)',
  'Bash(pnpm db:indexes *)',
  'Bash(pnpm run seed *)',
  'Bash(pnpm seed *)',
  'Bash(tsx scripts/seed.ts *)',
  'Bash(pnpm exec tsx scripts/seed.ts *)',
  'Bash(tsx scripts/migrate-*)',
  'Bash(pnpm exec tsx scripts/migrate-*)',
  'Bash(tsx scripts/build-indexes.ts *)',
  'Bash(tsx scripts/drop-tags.ts *)',
  'Bash(pnpm exec tsx scripts/drop-tags.ts *)',
  'Bash(pnpm exec tsx scripts/build-indexes.ts *)',
  'Bash(tsx scripts/import-tags.ts *)',
  'Bash(pnpm exec tsx scripts/import-tags.ts *)',
];

const settingsJson = (askRules: string[]): string =>
  JSON.stringify({ permissions: { ask: askRules } });

const projectTree = (): Tree => ({
  '.claude/settings.json': settingsJson(COMPLETE_RULES),
  'package.json': JSON.stringify({
    scripts: {
      build: 'next build',
      'db:indexes': 'pnpm exec tsx scripts/build-indexes.ts',
      dev: 'next dev --turbopack',
      'images:hash': 'pnpm exec tsx scripts/hash-images.ts',
      'report:read': 'pnpm exec tsx scripts/read-report.ts',
      seed: 'tsx scripts/seed.ts',
    },
  }),
  'scripts/seed.ts': DRIVER_WRITE,
  'scripts/build-indexes.ts': INDEX_WRITE,
  'scripts/drop-tags.ts': TOOL_WRITE,
  'scripts/hash-images.ts': HASH_ONLY,
  'scripts/list-tags.ts': TOOL_READ,
  'scripts/import-tags.ts': MONGOOSE_WRITE,
  'scripts/migrate-releases.spec.ts': DRIVER_WRITE,
  'scripts/migrate-releases.ts': DRIVER_WRITE,
  'scripts/read-report.ts': DRIVER_READ,
});

let root = '';

const writeFile = (relativePath: string, contents: string): void => {
  const target = join(root, relativePath);

  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, contents);
};

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'database-ask-rules-'));
  Object.entries(projectTree()).forEach(([relativePath, contents]) =>
    writeFile(relativePath, contents)
  );
});

afterEach(() => {
  rmSync(root, { force: true, recursive: true });
});

describe('findDatabaseWritingFiles', () => {
  it('finds scripts that load a database client and write through it', () => {
    expect(findDatabaseWritingFiles(root)).toEqual([
      'scripts/build-indexes.ts',
      'scripts/drop-tags.ts',
      'scripts/import-tags.ts',
      'scripts/migrate-releases.ts',
      'scripts/seed.ts',
    ]);
  });
});

describe('requiredAskCommands', () => {
  it('requires direct tsx runs of database-writing files and package scripts that change data', () => {
    expect(requiredAskCommands(root)).toEqual([
      'pnpm db:indexes',
      'pnpm dev',
      'pnpm exec tsx scripts/build-indexes.ts',
      'pnpm exec tsx scripts/drop-tags.ts',
      'pnpm exec tsx scripts/import-tags.ts',
      'pnpm exec tsx scripts/migrate-releases.ts',
      'pnpm exec tsx scripts/seed.ts',
      'pnpm run db:indexes',
      'pnpm run dev',
      'pnpm run seed',
      'pnpm seed',
      'tsx scripts/build-indexes.ts',
      'tsx scripts/drop-tags.ts',
      'tsx scripts/import-tags.ts',
      'tsx scripts/migrate-releases.ts',
      'tsx scripts/seed.ts',
    ]);
  });
});

describe('the local runner of the Stripe webhook', () => {
  // Its writes are in the Lambda's handlers, which the search of `scripts/` never reads.
  const RUNNER_ENTRY = 'stripe-webhook/src/local-runner/main.ts';
  // Its package script passes a flag before the entry, and that flag is what
  // loads `.env`: the run with a flag needs an ask rule of its own.
  const ENV_FILE_FLAG = '--env-file-if-exists=.env';
  const runnerCommands = (): string[] =>
    requiredAskCommands(root).filter((command) => command.includes('stripe'));

  beforeEach(() => {
    writeFile(
      'package.json',
      JSON.stringify({
        scripts: {
          stripe: 'stripe listen --forward-to http://127.0.0.1:4242/webhooks/stripe',
          'stripe:webhook': `pnpm exec tsx --env-file-if-exists=.env ${RUNNER_ENTRY}`,
        },
      })
    );
  });

  it('requires its entry, bare and behind a flag, and the package script that runs it', () => {
    writeFile(RUNNER_ENTRY, 'await startRunner();\n');

    expect(runnerCommands()).toEqual([
      `pnpm exec tsx ${ENV_FILE_FLAG} ${RUNNER_ENTRY}`,
      `pnpm exec tsx ${RUNNER_ENTRY}`,
      'pnpm run stripe:webhook',
      'pnpm stripe:webhook',
      `tsx ${ENV_FILE_FLAG} ${RUNNER_ENTRY}`,
      `tsx ${RUNNER_ENTRY}`,
    ]);
  });

  it('requires nothing for it where the entry does not exist', () => {
    expect(runnerCommands()).toEqual([]);
  });

  it('reports the entry and its package script where no ask rule matches them', () => {
    writeFile(RUNNER_ENTRY, 'await startRunner();\n');

    expect(findMissingAskRules(root).filter((command) => command.includes('stripe'))).toEqual([
      `pnpm exec tsx ${ENV_FILE_FLAG} ${RUNNER_ENTRY}`,
      `pnpm exec tsx ${RUNNER_ENTRY}`,
      'pnpm run stripe:webhook',
      'pnpm stripe:webhook',
      `tsx ${ENV_FILE_FLAG} ${RUNNER_ENTRY}`,
      `tsx ${RUNNER_ENTRY}`,
    ]);
  });
});

describe('matchesAskRule', () => {
  it.each([
    ['Bash(pnpm run seed *)', 'pnpm run seed'],
    ['Bash(pnpm run seed *)', 'pnpm run seed --reset'],
    ['Bash(tsx scripts/migrate-*)', 'tsx scripts/migrate-releases.ts'],
    ['Bash(pnpm exec next dev *)', 'pnpm exec next dev --turbopack'],
  ])('%s matches %j', (rule, command) => {
    expect(matchesAskRule(rule, command)).toBe(true);
  });

  it.each([
    ['Bash(pnpm run seed *)', 'pnpm run seeds'],
    ['Bash(tsx scripts/migrate-*)', 'tsx scripts/other.ts'],
    ['Read(.env)', 'cat .env'],
  ])('%s does not match %j', (rule, command) => {
    expect(matchesAskRule(rule, command)).toBe(false);
  });
});

describe('findMissingAskRules', () => {
  it('reports nothing when every required command has an ask rule', () => {
    expect(findMissingAskRules(root)).toEqual([]);
  });

  it('reports required commands that no ask rule matches', () => {
    writeFile(
      '.claude/settings.json',
      settingsJson(COMPLETE_RULES.filter((rule) => !rule.includes('migrate')))
    );

    expect(findMissingAskRules(root)).toEqual([
      'pnpm exec tsx scripts/migrate-releases.ts',
      'tsx scripts/migrate-releases.ts',
    ]);
  });
});

describe('the board bot', () => {
  // Its two entries leave the writing to the modules they load.
  it('requires both entries and their package scripts', () => {
    const entries = ['scripts/board-bot/board-bot.ts', 'scripts/board-bot/board-bot-clear.ts'];
    for (const entry of entries) writeFile(entry, 'await main();\n');
    writeFile(
      'package.json',
      JSON.stringify({
        scripts: {
          'board:bot': `pnpm exec tsx ${entries[0]}`,
          'board:bot:clear': `pnpm exec tsx ${entries[1]}`,
        },
      })
    );

    expect(requiredAskCommands(root)).toEqual(
      expect.arrayContaining([
        ...entries.map((entry) => `pnpm exec tsx ${entry}`),
        'pnpm run board:bot',
        'pnpm board:bot',
        'pnpm run board:bot:clear',
        'pnpm board:bot:clear',
      ])
    );
  });
});

describe('this repository', () => {
  it('has an ask rule for every command that can write to the database', () => {
    expect(findMissingAskRules(REPO_ROOT)).toEqual([]);
  });
});
