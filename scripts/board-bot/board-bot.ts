/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { openDatabase, type ToolDatabase } from '../database/open-database';
import { ensureIndexes } from '../ensure-indexes';
import { auditBoard } from './plan/audit';
import { yearBefore } from './plan/calendar';
import { seededRandom } from './plan/random';
import { createAccounts, endRun, makeAdmin } from './run/accounts';
import { readAuditedRows } from './run/audited-rows';
import { openBackstage } from './run/backstage';
import { boardDates } from './run/board-dates';
import { readBoard } from './run/board-state';
import { CLIPS_FOLDER, readyClips } from './run/clips-folder';
import { typesPhrase } from './run/confirm';
import { readEnvFiles } from './run/env-files';
import { fillBoard } from './run/fill';
import { checkPlace, readLiveTopicIds } from './run/live-check';
import { readOptions, type Options } from './run/options';
import { writePace } from './run/pace';
import { dockerPlace, livePlace, type Place } from './run/place';
import { safeMessage } from './run/safe-message';

/**
 * `pnpm run board:bot`: fills the community board with threads, replies and
 * votes by 44 bots, through the site's own pages in Chrome, and dates them
 * over the year before. It works on a database in Docker unless `--live` is
 * given. A second run brings the board up to the number asked for.
 *
 * See `docs/board-bot.md`.
 */

const LANES = 10;
const say = (line: string): void => console.info(line);

/** Checks that the database is the one meant, and makes a Docker one ready. */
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
  if (!isLive) await ensureIndexes(db);
};

const agreesToGoLive = (threads: number): Promise<boolean> =>
  typesPhrase(
    `This writes ${threads} threads by 44 bots to the LIVE board, where everyone sees them.`,
    'fill the live board'
  );

const report = async (database: ToolDatabase): Promise<void> => {
  const { topics, threads, votes, have, held, clips } = await readBoard(database);
  const replies = threads.reduce((sum, thread) => sum + thread.replies, 0);
  say(
    `The bots have ${topics.length} topics, ${threads.length} threads (${have.links} with a link, ` +
      `${have.pictures} with a picture, ${clips.length} with a clip), ${replies} replies and ` +
      `${votes.length} votes. ${have.unwanted} posts were removed, and ${held.length} wait.`
  );
  const findings = auditBoard(await readAuditedRows(database), new Date());
  if (findings.length === 0) {
    say('Every date holds.');
    return;
  }
  for (const finding of findings) console.error(`Wrong: ${finding}`);
  process.exitCode = 1;
};

const run = async (database: ToolDatabase, place: Place, options: Options): Promise<void> => {
  const startedAt = Date.now();
  const span = yearBefore(new Date(startedAt));
  await createAccounts(database, { span, random: seededRandom('accounts') });
  const dates = await boardDates(database);

  try {
    await makeAdmin(database);
    const { keepsBuild, threads } = options;
    const backstage = await openBackstage({ place, database, keepsBuild, say });
    try {
      const { desk } = backstage;
      await fillBoard(
        { database, dates, desk, pace: writePace(), lanes: LANES, say },
        { threads, span, clips: await readyClips(), clipsFolder: CLIPS_FOLDER }
      );
    } finally {
      await backstage.close();
    }
  } finally {
    await endRun(database);
    await dates.settle([...(await readBoard(database)).ids.values()]);
  }
  await report(database);
  say(`Done in ${Math.round((Date.now() - startedAt) / 60_000)} minutes.`);
};

const main = async (): Promise<void> => {
  const options = readOptions(process.argv.slice(2));
  const place = options.isLive ? livePlace(readEnvFiles()) : dockerPlace;
  const database = openDatabase(place.databaseUrl);
  try {
    await checkDatabase(database, place);
    if (place.isLive && !(await agreesToGoLive(options.threads))) {
      say('Nothing was written.');
      return;
    }
    await run(database, place, options);
  } finally {
    await database.close();
  }
};

main().catch((error: unknown) => {
  console.error('The board bot stopped:', safeMessage(error));
  if (error instanceof Error && error.cause) console.error('Because:', safeMessage(error.cause));
  process.exitCode = 1;
});
