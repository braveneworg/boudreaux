/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { ALL_BOTS } from '../run/accounts';
import { filmClips } from './filming';
import { filmLapse, filmWhile } from './time-lapse';

import type { Studio } from './studio';

const FILL_CLIP = 'desktop-fill.mp4';
const CLEAR_CLIP = 'desktop-clear.mp4';

const counted = (count: number): string => count.toLocaleString('en-US');

/**
 * Fills the board and films it: the filling itself, when it starts from an
 * empty board, and then every other clip on the full one.
 */
export const filmBoard = async (studio: Studio, fill: () => Promise<void>): Promise<void> => {
  const { database } = studio;
  const bots = (await database.find('user', ALL_BOTS)).map(({ id }) => id);
  const isEmpty = (await database.count('boardTopic', { creatorId: { $in: bots } })) === 0;
  if (isEmpty) {
    const caption = (threads: number): string =>
      `44 bots fill the board: ${counted(threads)} messages`;
    await filmWhile(studio, { file: FILL_CLIP, caption }, fill);
  } else {
    await fill();
  }
  await filmClips(studio);
};

/** Films the board while what the bots made is deleted, a picture after each topic. */
export const filmClearing = (
  studio: Studio,
  clear: (afterTopic: () => Promise<void>) => Promise<void>
): Promise<void> => {
  const caption = (threads: number): string =>
    threads === 0
      ? 'Every bot’s post is gone.'
      : `Clearing the bots’ posts: ${counted(threads)} left`;
  return filmLapse(studio, { file: CLEAR_CLIP, caption }, clear);
};
