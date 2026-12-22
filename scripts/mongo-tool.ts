/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Runs a MongoDB Database Tools command, the dump's or the restore's, for
 * scripts/mongo-dump.ts and scripts/mongo-restore.ts.
 */

import { spawn } from '../src/lib/system-utils';

// A tool's closing summary is its last line; keeping only the log's end lets
// a long run stream through without holding its whole log.
const LOG_TAIL = 4096;

export interface MongoToolRun {
  code: number | null;
  logTail: string;
}

export const TOOLS_HELP: readonly string[] = [
  'Make sure MongoDB Database Tools are installed:',
  '  macOS: brew install mongodb/brew/mongodb-database-tools',
  '  Ubuntu/Debian: sudo apt-get install mongodb-database-tools',
  '  Windows: Download from https://www.mongodb.com/try/download/database-tools',
];

/** Hides the URI's password, in either spelling, wherever a log line shows it. */
const redactorOf = (uri: string): ((line: string) => string) => {
  const { password } = new URL(uri);
  const spellings = [...new Set([password, decodeURIComponent(password)])].filter(Boolean);
  return (line) => spellings.reduce((shown, secret) => shown.split(secret).join('***'), line);
};

/**
 * Runs `tool --uri=<uri> ...args` with no shell, so the URI is never part of
 * a command line an error repeats. Shows the tool's log (stderr) a line at a
 * time as it comes, with the URI's password hidden: the tools print the
 * whole URI when they cannot connect. Resolves with the exit code and the
 * log's last 4 KiB; rejects when the tool cannot be started.
 */
export const runMongoTool = (
  tool: string,
  uri: string,
  args: readonly string[]
): Promise<MongoToolRun> =>
  new Promise((done, fail) => {
    const child = spawn(tool, [`--uri=${uri}`, ...args], {
      stdio: ['inherit', 'inherit', 'pipe'],
    });
    const redact = redactorOf(uri);
    let logTail = '';
    let partLine = '';
    const show = (text: string): void => {
      const shown = redact(text);
      process.stderr.write(shown);
      logTail = (logTail + shown).slice(-LOG_TAIL);
    };
    child.stderr.on('data', (chunk: Buffer) => {
      const lines = (partLine + chunk.toString()).split('\n');
      partLine = lines.pop() ?? '';
      lines.forEach((line) => show(`${line}\n`));
    });
    child.on('error', fail);
    child.on('close', (code) => {
      if (partLine) show(partLine);
      done({ code, logTail });
    });
  });

/** The reason a tool could not be started, for a failure message. */
export const startFailureOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);
