/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { openDatabase, type ToolDatabase } from '../database/open-database';
import { checkCamera } from './film/camera';
import { filmClearing } from './film/film-board';
import { openBackstage } from './run/backstage';
import { applyClearing, readClearing, type Clearing } from './run/clear';
import { filesInS3, filesOnShelf, type ClearedFiles } from './run/cleared-files';
import { typesPhrase } from './run/confirm';
import { readEnvFiles } from './run/env-files';
import { SHELF_FOLDER, fileShelf } from './run/file-shelf';
import { hearInterruptions } from './run/interruptions';
import { checkPlace, readLiveTopicIds } from './run/live-check';
import { oneRunAtATime } from './run/one-run';
import { readOptions, type Options } from './run/options';
import { dockerPlace, livePlace, type Place } from './run/place';
import { safeMessage } from './run/safe-message';
import { signEveryoneOut } from './run/sign-out';

/**
 * `pnpm run board:bot:clear`: deletes what the bots made. It shows how much
 * that is and asks first. On Docker unless `--live` is given.
 *
 * See `docs/auto-generated/board-bot.md`.
 */

const say = (line: string): void => console.info(line);

const describe = ({ topicIds, messageIds, botIds, files, kept }: Clearing): string =>
  [
    `This deletes ${topicIds.length} topics, ${messageIds.length} messages with their votes, ` +
      `${files.length} uploaded files and ${botIds.length} accounts, all of them the bots’.`,
    ...(kept.topicIds.length > 0
      ? [
          `Members wrote in ${kept.topicIds.length} of the bots’ topics. Those stay, with ` +
            `${kept.messageIds.length} messages by bots in threads a member answered, and ` +
            `${kept.botIds.length} bots’ accounts.`,
        ]
      : []),
  ].join('\n');

const agrees = async (isSure: boolean, { isLive }: Place): Promise<boolean> =>
  isSure || typesPhrase(`The board is the ${isLive ? 'LIVE' : 'Docker'} one.`, 'delete them');

type AfterTopic = () => Promise<void>;

/** The board to clear, and how. */
interface FilmedClearing {
  database: ToolDatabase;
  place: Place;
  keepsBuild: boolean;
}

/** Films the board while it is cleared, on a site that runs for as long. Ctrl-C ends both. */
const filmed = async (
  { database, place, keepsBuild }: FilmedClearing,
  work: (afterTopic: AfterTopic) => Promise<void>
): Promise<void> => {
  const { signal, ignore } = hearInterruptions(say);
  try {
    const parts = { place, database, keepsBuild, hasCast: false, signal, say };
    const { desk, dress, close } = await openBackstage(parts);
    try {
      await filmClearing({ desk, dress, database, signal, say }, (takeFrame) =>
        work(async () => {
          signal.throwIfAborted();
          await takeFrame();
        })
      );
    } finally {
      await close();
    }
  } finally {
    ignore();
  }
};

const storeOf = ({ storage }: Place): ClearedFiles =>
  storage.isLocal ? filesOnShelf(fileShelf(SHELF_FOLDER), storage) : filesInS3(storage);

const clear = async (database: ToolDatabase, place: Place, options: Options): Promise<void> => {
  const { isSure, films, keepsBuild } = options;
  const topics = await database.find('boardTopic', { title: { $ne: '' } });
  checkPlace({
    isLive: place.isLive,
    liveIds: await readLiveTopicIds(),
    storedIds: topics.map(({ id }) => id),
  });
  const clearing = await readClearing(database);
  if (clearing.botIds.length + clearing.kept.botIds.length === 0) {
    say('There are no bots on this board.');
    return;
  }
  say(describe(clearing));
  if (!(await agrees(isSure, place))) {
    say('Nothing was deleted.');
    return;
  }

  // Whoever stays is a member like any other, whatever a stopped run left them as.
  await signEveryoneOut(database, { warn: console.error });
  const work = async (afterTopic?: AfterTopic): Promise<void> => {
    await applyClearing(database, { store: storeOf(place), afterTopic });
  };
  if (films) await filmed({ database, place, keepsBuild }, work);
  else await work();
  say('Deleted.');
};

const main = async (): Promise<void> => {
  const options = readOptions(process.argv.slice(2));
  const letGo = await oneRunAtATime();
  const place = options.isLive ? livePlace(readEnvFiles()) : dockerPlace;
  const database = openDatabase(place.databaseUrl);
  try {
    if (options.films) await checkCamera();
    await clear(database, place, options);
  } finally {
    await database.close();
    await letGo();
  }
};

main().catch((error: unknown) => {
  console.error('The board was not cleared:', safeMessage(error));
  process.exitCode = 1;
});
