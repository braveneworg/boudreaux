/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

import { goTo, waitForBoard } from '../browser/desk';
import { readBotIds } from '../run/accounts';
import { CLIPS_FOLDER } from '../run/clips-folder';
import { asError } from '../run/lanes';
import { safeMessage } from '../run/safe-message';
import { tellOfFailures } from '../run/shift';
import { withFilm, type Fit } from './camera';
import { drawOver, showCaption, waitForOverlay } from './overlay';
import { SCREENS, type Studio } from './studio';

import type { ToolDatabase } from '../../database/open-database';

/** How long the clip is, however long what it shows took. */
const CLIP: Fit = { least: 20, most: 36 };
const FIRST_PAUSE_MS = 400;
/** Each pause is a little longer than the one before: nobody knows how long the work will take. */
const pauseAfter = (frame: number): number => FIRST_PAUSE_MS * (1 + frame / 60);
/** How many frames are taken of one topic before the next: two seconds of the clip, or so. */
const FRAMES_A_TOPIC = 60;

const threadsOf = async (database: ToolDatabase, bots: readonly string[]): Promise<number> =>
  database.count('boardMessage', {
    authorId: { $in: bots },
    parentId: null,
    status: 'APPROVED',
    isDescription: { $ne: true },
  });

/** The board as a visitor finds it: the list, or one topic after another once there are some. */
const pathFor = (topics: readonly string[], frame: number): string => {
  const topicId = topics.at(Math.floor(frame / FRAMES_A_TOPIC) % Math.max(topics.length, 1));
  return topicId ? `/community?sort=recent&topic=${topicId}` : '/community?sort=recent';
};

/** Takes a frame of the board as it is now. One that fails is one frame less. */
type TakeFrame = () => Promise<void>;

interface TimeLapse {
  file: string;
  /** What is written over a frame, by how many messages the bots have. */
  caption: (threads: number) => string;
}

/**
 * Makes a clip in which hours pass in seconds, of the frames `work` has
 * taken. The board is shown as it was before the work and as it is after.
 * A clip that fails is told of, and does not stop the work.
 */
export const filmLapse = async (
  { desk, database, dress, signal, say }: Studio,
  { file, caption }: TimeLapse,
  work: (takeFrame: TakeFrame) => Promise<void>
): Promise<void> => {
  const bots = await readBotIds(database);
  const missed: Error[] = [];
  const context = await desk.seat(null, { options: SCREENS.desktop, prepare: dress });
  try {
    const page = await context.newPage();
    await drawOver(page, true);

    await withFilm(async (film) => {
      let taken = 0;
      const showBoard = async (): Promise<void> => {
        const topics = await database.find('boardTopic', { creatorId: { $in: bots } });
        const topicIds = topics.map(({ id }) => id);
        await goTo(page, pathFor(topicIds, taken));
        await waitForBoard(page);
        await waitForOverlay(page);
        await showCaption(page, caption(await threadsOf(database, bots)));
        await film.snap(page);
        taken += 1;
      };
      const takeFrame = async (): Promise<void> => {
        // The work is not to stop because the camera did.
        if (signal.aborted) return;
        await showBoard().catch((error: unknown) => missed.push(asError(error)));
      };

      await takeFrame();
      await work(takeFrame);
      await takeFrame();
      signal.throwIfAborted();
      await film
        .develop(path.join(CLIPS_FOLDER, file), CLIP)
        .catch((error: unknown) => say(`${file} was not made: ${safeMessage(error)}`));
    });
  } finally {
    await context.close();
  }
  if (missed.length > 0) say(`${missed.length} frames of ${file} were not taken:`);
  tellOfFailures(say, missed);
};

/** Films work that says nothing of how far it is: a frame now and then, for as long as it takes. */
export const filmWhile = (
  studio: Studio,
  lapse: TimeLapse,
  work: () => Promise<void>
): Promise<void> =>
  filmLapse(studio, lapse, async (takeFrame) => {
    let isDone = false;
    const filming = (async (): Promise<void> => {
      for (let frame = 0; !isDone; frame += 1) {
        await delay(pauseAfter(frame));
        await takeFrame();
      }
    })();
    try {
      await work();
    } finally {
      isDone = true;
      await filming;
    }
  });
