/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { CLIPS } from '../plan/clips';
import { readyClips } from '../run/clips-folder';
import { safeMessage } from '../run/safe-message';
import { SCENES } from './scenes';
import { strikeSet } from './strike';
import { filmClip, type Studio } from './studio';

/** A scene that fails once may have met a slow moment; twice, and it is the scene. */
const TAKES = 2;

/** Films a clip, again if it has to. Answers whether there is one. */
const isFilmed = async (studio: Studio, clip: (typeof CLIPS)[number]): Promise<boolean> => {
  for (let take = 1; take <= TAKES; take += 1) {
    studio.signal.throwIfAborted();
    try {
      await filmClip(studio, clip);
      return true;
    } catch (error) {
      studio.say(`  ${clip.file}, take ${take}: ${safeMessage(error)}`);
    }
  }
  return false;
};

/**
 * Plays and films every clip that is not in the clips folder yet, one after
 * another, and leaves the board as it was. To film one again, delete it
 * there. @throws When a scene could not be played, once the others are done.
 */
export const filmClips = async (studio: Studio): Promise<void> => {
  const ready = new Set((await readyClips()).map(({ file }) => file));
  const missing = CLIPS.filter(({ file }) => SCENES.has(file) && !ready.has(file));
  studio.say(`Filming ${missing.length} clips`);
  const failed: string[] = [];
  for (const clip of missing) {
    const since = new Date();
    try {
      if (await isFilmed(studio, clip)) studio.say(`  ${clip.file}`);
      else failed.push(clip.file);
    } finally {
      await strikeSet(studio.database, since);
    }
  }
  if (failed.length > 0) throw new Error(`Not filmed: ${failed.join(', ')}`);
};
