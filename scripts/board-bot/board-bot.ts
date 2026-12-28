/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { setTimeout as delay } from 'node:timers/promises';

import { openDatabase, type ToolDatabase } from '../database/open-database';
import { ensureIndexes } from '../ensure-indexes';
import { checkCamera } from './film/camera';
import { filmBoard } from './film/film-board';
import { yearBefore } from './plan/calendar';
import { seededRandom } from './plan/random';
import { createAccounts, makeAdmin, readBotIds } from './run/accounts';
import { openBackstage } from './run/backstage';
import { boardDates } from './run/board-dates';
import { readBoard } from './run/board-state';
import { CLIPS_FOLDER, checkClips, readyClips } from './run/clips-folder';
import { typesPhrase } from './run/confirm';
import { readEnvFiles } from './run/env-files';
import { fillBoard } from './run/fill';
import { hearInterruptions } from './run/interruptions';
import { checkPlace, readLiveTopicIds } from './run/live-check';
import { oneRunAtATime } from './run/one-run';
import { readOptions, type Options } from './run/options';
import { boardPace } from './run/pace';
import { dockerPlace, livePlace, type Place } from './run/place';
import { reportOn } from './run/report';
import { safeMessage } from './run/safe-message';
import { signEveryoneOut } from './run/sign-out';
import { checkStorage } from './run/storage-check';

import type { Clip } from './plan/threads';

/**
 * `pnpm run board:bot`: fills the community board with threads, replies and
 * votes by 44 bots, through the site's own pages in Chrome, and dates them
 * over the year before. It works on a database in Docker unless `--live` is
 * given. A second run brings the board up to the number asked for.
 *
 * See `docs/auto-generated/board-bot.md`.
 */

const LANES = 10;
const say = (line: string): void => console.info(line);

/** Checks that the database is the one meant, and that it can be filled; makes a Docker one ready. */
const checkDatabase = async (database: ToolDatabase, { isLive }: Place): Promise<void> => {
  const { db } = await database.connection();
  if (!db) throw new Error('The database is not open');
  const topics = await db
    .collection('boardTopics')
    .find({}, { projection: { _id: 1 } })
    .toArray();
  checkPlace({
    isLive,
    liveIds: await readLiveTopicIds(),
    storedIds: topics.map(({ _id }) => String(_id)),
  });
  if (isLive) checkClips(await readyClips(), (await readBoard(database)).clips);
  else await ensureIndexes(db);
};

const agreesToGoLive = (threads: number): Promise<boolean> =>
  typesPhrase(
    `This writes ${threads} threads by 44 bots to the LIVE board, where everyone sees them.`,
    'fill the live board'
  );

interface Run {
  database: ToolDatabase;
  place: Place;
  options: Options;
  clips: readonly Clip[];
  signal: AbortSignal;
}

/** Fills the board, and films it when asked to. However it ends, no bot is left signed in. */
const fill = async ({ database, place, options, clips, signal }: Run): Promise<void> => {
  const { keepsBuild, threads, films } = options;
  const span = yearBefore(new Date());
  await createAccounts(database, { span, random: seededRandom('accounts') });
  const dates = await boardDates(database);
  // A bot that waits for its turn stops waiting when the run is interrupted.
  const pace = boardPace({ sleep: (ms) => delay(ms, undefined, { signal }) });

  try {
    await makeAdmin(database);
    const parts = { place, database, keepsBuild, hasCast: true, signal, say, onRead: pace.read };
    const { desk, dress, close } = await openBackstage(parts);
    try {
      const work = (): Promise<void> =>
        fillBoard(
          { database, dates, desk, pace, lanes: LANES, say },
          { threads, span, clips, clipsFolder: CLIPS_FOLDER }
        );
      if (films) await filmBoard({ desk, database, dress, signal, say }, work);
      else await work();
    } finally {
      await close();
    }
  } finally {
    await signEveryoneOut(database, { warn: console.error });
    await dates.settle(await readBotIds(database));
  }
};

/** Runs until the board is full or something ends it, and says which. */
const run = async (parts: Omit<Run, 'signal' | 'clips'>): Promise<void> => {
  const startedAt = Date.now();
  const clips = await readyClips();
  const { signal, ignore } = hearInterruptions(say);
  try {
    await checkStorage(parts.place.storage);
    await fill({ ...parts, clips, signal });
  } catch (error) {
    // What fails once the browser is shut is not why the run ended.
    signal.throwIfAborted();
    throw error;
  } finally {
    ignore();
  }
  signal.throwIfAborted();

  const { database, options } = parts;
  const { summary, problems } = await reportOn(database, {
    threads: options.threads,
    clips: clips.length,
  });
  say(summary);
  if (problems.length === 0) say('Nothing is missing, and every date holds.');
  else process.exitCode = 1;
  for (const problem of problems) console.error(problem);
  say(`Done in ${Math.round((Date.now() - startedAt) / 60_000)} minutes.`);
};

const main = async (): Promise<void> => {
  const options = readOptions(process.argv.slice(2));
  const letGo = await oneRunAtATime();
  const place = options.isLive ? livePlace(readEnvFiles()) : dockerPlace;
  const database = openDatabase(place.databaseUrl);
  try {
    await checkDatabase(database, place);
    if (options.films) await checkCamera();
    if (place.isLive && !(await agreesToGoLive(options.threads))) {
      say('Nothing was written.');
      return;
    }
    await run({ database, place, options });
  } finally {
    await database.close();
    await letGo();
  }
};

main().catch((error: unknown) => {
  console.error('The board bot stopped:', safeMessage(error));
  if (error instanceof Error && error.cause) console.error('Because:', safeMessage(error.cause));
  process.exitCode = 1;
});
