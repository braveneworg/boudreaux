/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

import { goTo, waitForBoard } from '../browser/desk';
import { ALL_BOTS } from '../run/accounts';
import { CLIPS_FOLDER } from '../run/clips-folder';
import { safeMessage } from '../run/safe-message';
import { withFilm, type Fit } from './camera';
import { drawOver, showCaption, waitForOverlay } from './overlay';
import { SCREENS, type Studio } from './studio';

import type { ToolDatabase } from '../../database/open-database';

/** How long the clip is, however long what it shows took. */
const CLIP: Fit = { least: 20, most: 36 };
const FIRST_PAUSE_MS = 400;
/** Each pause is a little longer than the one before: nobody knows how long the work will take. */
const pauseAfter = (picture: number): number => FIRST_PAUSE_MS * (1 + picture / 60);
/** How many pictures are taken of one topic before the next: two seconds of the clip, or so. */
const PICTURES_A_TOPIC = 60;

const threadsOf = async (database: ToolDatabase, bots: readonly string[]): Promise<number> =>
  database.count('boardMessage', {
    authorId: { $in: bots },
    parentId: null,
    status: 'APPROVED',
    isDescription: { $ne: true },
  });

/** The board as a visitor finds it: the list, or one topic after another once there are some. */
const pathFor = (topics: readonly string[], picture: number): string => {
  const topicId = topics.at(Math.floor(picture / PICTURES_A_TOPIC) % Math.max(topics.length, 1));
  return topicId ? `/community?sort=recent&topic=${topicId}` : '/community?sort=recent';
};

/** Takes a picture of the board as it is now. One that fails is one picture less. */
type TakePicture = () => Promise<void>;

interface TimeLapse {
  file: string;
  /** What is written over a picture, by how many messages the bots have. */
  caption: (threads: number) => string;
}

/**
 * Makes a clip in which hours pass in seconds, of the pictures `work` has
 * taken. The board is shown as it was before the work and as it is after.
 * A clip that fails is told of, and does not stop the work.
 */
export const filmLapse = async (
  { desk, database, dress, say }: Studio,
  { file, caption }: TimeLapse,
  work: (takePicture: TakePicture) => Promise<void>
): Promise<void> => {
  const bots = (await database.find('user', ALL_BOTS)).map(({ id }) => id);
  const context = await desk.seat(null, { options: SCREENS.desktop, prepare: dress });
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
    const takePicture = (): Promise<void> => showBoard().catch(() => undefined);

    await takePicture();
    await work(takePicture);
    await takePicture();
    await film
      .develop(path.join(CLIPS_FOLDER, file), CLIP)
      .catch((error: unknown) => say(`${file} was not made: ${safeMessage(error)}`));
  });
  await context.close();
};

/** Films work that says nothing of how far it is: a picture now and then, for as long as it takes. */
export const filmWhile = (
  studio: Studio,
  lapse: TimeLapse,
  work: () => Promise<void>
): Promise<void> =>
  filmLapse(studio, lapse, async (takePicture) => {
    let isDone = false;
    const filming = (async (): Promise<void> => {
      for (let picture = 0; !isDone; picture += 1) {
        await delay(pauseAfter(picture));
        await takePicture();
      }
    })();
    try {
      await work();
    } finally {
      isDone = true;
      await filming;
    }
  });
