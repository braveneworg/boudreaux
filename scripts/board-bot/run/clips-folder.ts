/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { readdir } from 'node:fs/promises';
import { homedir } from 'node:os';
import path from 'node:path';

import { CLIPS } from '../plan/clips';
import { isMissing } from './file-shelf';

import type { Clip } from '../plan/threads';

/** Where the clips are kept, for the owner to look through and for a run to post. */
export const CLIPS_FOLDER = path.join(homedir(), 'Movies', 'boudreaux-board-bot');

/** The clips that were filmed: none before the first time. */
export const readyClips = async (folder = CLIPS_FOLDER): Promise<Clip[]> => {
  const files = await readdir(folder).catch((error: unknown): string[] => {
    if (isMissing(error)) return [];
    throw error;
  });
  return CLIPS.filter(({ file }) => files.includes(file));
};

/**
 * Checks that every clip can be posted, or was: a thread takes the place of
 * one that is missing, and then there is none left for it.
 *
 * @throws When some are neither in the folder nor on the board, naming them.
 */
export const checkClips = (ready: readonly Clip[], posted: readonly string[]): void => {
  const missing = CLIPS.map(({ file }) => file).filter(
    (name) => !posted.includes(name) && !ready.some(({ file }) => file === name)
  );
  if (missing.length > 0) {
    throw new Error(`Film these on Docker first, with --film: ${missing.join(', ')}`);
  }
};
