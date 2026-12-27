/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { readdir } from 'node:fs/promises';
import { homedir } from 'node:os';
import path from 'node:path';

import { CLIPS } from '../plan/clips';

import type { Clip } from '../plan/threads';

/** Where the clips are kept, for the owner to look through and for a run to post. */
export const CLIPS_FOLDER = path.join(homedir(), 'Movies', 'boudreaux-board-bot');

/** The clips that were filmed: none before the first time. */
export const readyClips = async (): Promise<Clip[]> => {
  const files = await readdir(CLIPS_FOLDER).catch((): string[] => []);
  return CLIPS.filter(({ file }) => files.includes(file));
};
