/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { spawn, type ChildProcess } from 'node:child_process';
import { createWriteStream, existsSync } from 'node:fs';
import { cp, copyFile, mkdir, rm } from 'node:fs/promises';
import path from 'node:path';

import { BUILD_FOLDER, appSettings, buildSettings } from './app-settings';
import { shellBasics } from './shell-basics';

import type { Place } from './place';

/** Where the bot's copy of the site answers. The build has the address in it, so it never changes. */
export const APP_URL = 'http://localhost:3199';

const STANDALONE = path.join(BUILD_FOLDER, 'standalone');
/** The server Next.js writes is CommonJS, which this package's `.js` files are not. */
const SERVER = path.join(STANDALONE, 'server.cjs');
const LOG = '.next/board-bot-site.log';
const ENV_FILES = ['.env', '.env.local', '.env.production', '.env.production.local'];

const START_TRIES = 120;
const START_GAP_MS = 500;
const STOP_MS = 5000;

const ended = (program: ChildProcess): Promise<number | null> =>
  new Promise((resolve, reject) => {
    program.once('error', reject);
    program.once('exit', resolve);
  });

/**
 * Copies in what a Docker image adds to the build, and takes out the env
 * files Next.js copied. The server comes last: a build that has it is whole.
 */
const completeBuild = async (): Promise<void> => {
  await cp('public', path.join(STANDALONE, 'public'), { recursive: true });
  await cp(path.join(BUILD_FOLDER, 'static'), path.join(STANDALONE, BUILD_FOLDER, 'static'), {
    recursive: true,
  });
  await Promise.all(ENV_FILES.map((name) => rm(path.join(STANDALONE, name), { force: true })));
  await copyFile(path.join(STANDALONE, 'server.js'), SERVER);
};

/** Whether a build is there to run. */
export const isBuilt = (): boolean => existsSync(SERVER);

/** Builds the site as it is in this checkout: about a minute. `signal` ends it. */
export const buildSite = async (signal: AbortSignal): Promise<void> => {
  await mkdir(path.dirname(LOG), { recursive: true });
  const log = createWriteStream(LOG);
  const build = spawn('pnpm', ['exec', 'next', 'build', '--webpack'], {
    env: { ...shellBasics(), ...buildSettings({ appUrl: APP_URL }), NODE_ENV: 'production' },
    stdio: ['ignore', 'pipe', 'pipe'],
    signal,
  });
  build.stdout.pipe(log);
  build.stderr.pipe(log);
  const code = await ended(build);
  if (code !== 0) throw new Error(`The site did not build: see ${LOG}`);
  await completeBuild();
};

/** The bot's copy of the site, running. */
export interface RunningSite {
  url: string;
  stop: () => Promise<void>;
}

/** Whether the site answers with a page of topics: it is up, and has its database. */
const answers = async (): Promise<boolean> => {
  try {
    return (await fetch(`${APP_URL}/api/board/topics?take=1`)).ok;
  } catch {
    return false;
  }
};

/**
 * Starts the build on the run's database and storage.
 *
 * @throws When something else answers at its address, or it does not start.
 */
export const startSite = async (place: Place, standInUrl: string): Promise<RunningSite> => {
  if (await answers()) throw new Error(`Something already answers at ${APP_URL}: stop it first`);

  const log = createWriteStream(LOG);
  const server = spawn(process.execPath, [SERVER], {
    env: {
      ...shellBasics(),
      ...appSettings({ place, appUrl: APP_URL, standInUrl }),
      NODE_ENV: 'production',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  server.stdout.pipe(log);
  server.stderr.pipe(log);
  const exit = ended(server);
  const stop = async (): Promise<void> => {
    server.kill();
    // It first finishes what it is at, for as long as that takes, and the bots wait to be signed out.
    const cutShort = setTimeout(() => server.kill('SIGKILL'), STOP_MS);
    await exit;
    clearTimeout(cutShort);
  };

  for (let tries = 0; tries < START_TRIES; tries += 1) {
    if (server.exitCode !== null) break;
    if (await answers()) return { url: APP_URL, stop };
    await new Promise((resolve) => {
      setTimeout(resolve, START_GAP_MS);
    });
  }
  await stop();
  throw new Error(`The site did not start: see ${LOG}`);
};
