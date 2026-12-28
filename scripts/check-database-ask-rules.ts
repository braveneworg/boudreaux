/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
/**
 * Keeps the `.claude/settings.json` ask rules in step with the commands that
 * can write to a database. Worktrees carry the real env files, so a new
 * write-capable script must prompt for approval before it can reach the live
 * database; the adjacent spec fails the gate when a required command has no
 * matching rule.
 *
 * Detection is a heuristic over the script's own source: it needs both a
 * database client (Mongoose, the app's data layer, the Mongo driver) and a
 * write call. Writes buried in imported modules the script never names are
 * missed, and so is every source outside `scripts/`: an entry of that kind
 * is listed by name in `LISTED_WRITING_FILES`.
 */
import { existsSync, readdirSync, readFileSync } from 'fs';
import { join } from 'path';

const SCRIPT_DIRECTORIES = ['scripts'];
const SCRIPT_FILE = /\.(?:m?js|ts)$/;
const SPEC_FILE = /\.spec\.(?:m?js|ts)$/;
/** Source that loads a database client or the app's data layer. */
const DATABASE_CLIENT =
  /@\/lib\/mongoose|from 'mongoose'|@\/lib\/repositories\/|@\/lib\/services\/|database\/(?:open|with)-database|MongoClient|mongorestore|DATABASE_URL/;
/**
 * Calls that change data or indexes through Mongoose, a repository or service,
 * the tools' own database (`scripts/database`), or the Mongo driver.
 */
const DATABASE_WRITE =
  /\.(?:create|createMany|update|updateMany|upsert|delete|deleteMany|insertOne|insertMany|updateOne|replaceOne|deleteOne|remove|purge|bulkWrite|drop|createIndex|createIndexes|createCollection)\(|mongorestore/;
/** Package-script bodies that change data without naming a script file. */
const DATA_COMMAND = /\bnext\s+(?:dev|start)\b/;
const SCRIPT_REFERENCE = /scripts\/[\w./-]+\.(?:m?js|ts)/g;
/**
 * Entries that write to a database and that the search of `scripts/` does
 * not find. The local runner of the Stripe webhook stores purchases through
 * the Lambda's handlers, and the board bot's two entries leave the writing to
 * the modules they load.
 */
const LISTED_WRITING_FILES = [
  'scripts/board-bot/board-bot-clear.ts',
  'scripts/board-bot/board-bot.ts',
  'stripe-webhook/src/local-runner/main.ts',
];
/**
 * A flag before the path of a listed entry. It loads `.env`, and the package
 * script of the webhook's local runner passes it. Anybody can pass it to the
 * others, so each run with the flag needs an ask rule of its own: a rule for
 * the bare path does not match it.
 */
const FLAG_BEFORE_PATH = '--env-file-if-exists=.env';
const TSX_RUNNERS = ['tsx', 'pnpm exec tsx'];
const BASH_RULE = /^Bash\((.*)\)$/;
const BARE_COMMAND_SUFFIX = ' *';

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const readText = (path: string): string => {
  try {
    return readFileSync(path, 'utf8');
  } catch {
    return '';
  }
};

const readJson = (path: string): unknown => {
  try {
    const parsed: unknown = JSON.parse(readFileSync(path, 'utf8'));

    return parsed;
  } catch {
    return null;
  }
};

/** This checker's own patterns name database clients and write calls, so it skips itself. */
const CHECKER_FILE = 'scripts/check-database-ask-rules.ts';

const listScriptFiles = (root: string): string[] =>
  SCRIPT_DIRECTORIES.flatMap((directory) => {
    try {
      return readdirSync(join(root, directory), { encoding: 'utf8', recursive: true }).map(
        (entry) => `${directory}/${entry}`
      );
    } catch {
      return [];
    }
  }).filter((path) => SCRIPT_FILE.test(path) && !SPEC_FILE.test(path) && path !== CHECKER_FILE);

/**
 * Repo-relative files that write to a database, sorted: the script files
 * under `scripts/` that load a database client and write through it, and
 * the listed entries that exist.
 */
export const findDatabaseWritingFiles = (root: string): string[] =>
  [
    ...listScriptFiles(root).filter((path) => {
      const source = readText(join(root, path));

      return DATABASE_CLIENT.test(source) && DATABASE_WRITE.test(source);
    }),
    ...LISTED_WRITING_FILES.filter((path) => existsSync(join(root, path))),
  ].sort();

const packageScripts = (root: string): Array<[string, string]> => {
  const manifest = readJson(join(root, 'package.json'));
  const scripts = isRecord(manifest) ? manifest.scripts : undefined;

  if (!isRecord(scripts)) {
    return [];
  }

  return Object.entries(scripts).flatMap(([name, body]): Array<[string, string]> =>
    typeof body === 'string' ? [[name, body]] : []
  );
};

const changesData = (body: string, writingFiles: ReadonlySet<string>): boolean =>
  DATA_COMMAND.test(body) ||
  (body.match(SCRIPT_REFERENCE) ?? []).some((path) => writingFiles.has(path)) ||
  LISTED_WRITING_FILES.some((path) => writingFiles.has(path) && body.includes(path));

/**
 * Every command that must trigger an ask rule, sorted: direct `tsx` runs of
 * database-writing files, the same runs of a listed entry behind a flag, and
 * the `pnpm` forms of package scripts that change data (Next.js servers, or
 * a database-writing file).
 */
export const requiredAskCommands = (root: string): string[] => {
  const writingFiles = findDatabaseWritingFiles(root);
  const writingSet = new Set(writingFiles);
  const fileCommands = writingFiles.flatMap((path) =>
    TSX_RUNNERS.map((runner) => `${runner} ${path}`)
  );
  const flaggedCommands = LISTED_WRITING_FILES.filter((path) => writingSet.has(path)).flatMap(
    (path) => TSX_RUNNERS.map((runner) => `${runner} ${FLAG_BEFORE_PATH} ${path}`)
  );
  const scriptCommands = packageScripts(root)
    .filter(([, body]) => changesData(body, writingSet))
    .flatMap(([name]) => [`pnpm run ${name}`, `pnpm ${name}`]);

  return [...fileCommands, ...flaggedCommands, ...scriptCommands].sort();
};

/** `*`-only glob match: every literal part must appear in order, anchored at both ends. */
const globMatches = (glob: string, text: string): boolean => {
  const [first = '', ...rest] = glob.split('*');

  if (rest.length === 0) {
    return text === first;
  }

  if (!text.startsWith(first)) {
    return false;
  }

  const last = rest.at(-1) ?? '';
  const end = rest.slice(0, -1).reduce((position, part) => {
    if (position === -1) {
      return -1;
    }

    const index = text.indexOf(part, position);

    return index === -1 ? -1 : index + part.length;
  }, first.length);

  return end !== -1 && text.length - last.length >= end && text.endsWith(last);
};

/**
 * Whether a permission rule matches `command` under the documented Bash rule
 * syntax: `*` matches any characters, and a trailing ` *` also matches the
 * bare command. Non-Bash rules never match.
 */
export const matchesAskRule = (rule: string, command: string): boolean => {
  const pattern = BASH_RULE.exec(rule)?.[1];

  if (pattern === undefined) {
    return false;
  }

  const bareCommand = pattern.endsWith(BARE_COMMAND_SUFFIX)
    ? pattern.slice(0, -BARE_COMMAND_SUFFIX.length)
    : null;

  return globMatches(pattern, command) || command === bareCommand;
};

const askRules = (root: string): string[] => {
  const settings = readJson(join(root, '.claude', 'settings.json'));
  const permissions = isRecord(settings) ? settings.permissions : undefined;
  const ask: unknown = isRecord(permissions) ? permissions.ask : undefined;

  return Array.isArray(ask)
    ? ask.filter((rule: unknown): rule is string => typeof rule === 'string')
    : [];
};

/** Required commands that no ask rule in `.claude/settings.json` matches, sorted. */
export const findMissingAskRules = (root: string): string[] => {
  const rules = askRules(root);

  return requiredAskCommands(root).filter(
    (command) => !rules.some((rule) => matchesAskRule(rule, command))
  );
};
