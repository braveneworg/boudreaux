/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { CLIPS } from '../plan/clips';
import { checkClips, readyClips } from './clips-folder';

const NAMES = CLIPS.map(({ file }) => file);
const [first = '', ...others] = NAMES;

describe('readyClips', () => {
  let folder: string;

  beforeEach(async () => {
    folder = await mkdtemp(path.join(tmpdir(), 'clips-folder-'));
  });

  afterEach(() => rm(folder, { recursive: true, force: true }));

  it('finds the clips that were filmed, and nothing else in the folder', async () => {
    await writeFile(path.join(folder, first), 'x');
    await writeFile(path.join(folder, 'holiday.mp4'), 'x');

    expect((await readyClips(folder)).map(({ file }) => file)).toEqual([first]);
  });

  it('finds none before the first time', async () => {
    await expect(readyClips(path.join(folder, 'not-there'))).resolves.toEqual([]);
  });

  it('does not take a folder it cannot read for an empty one', async () => {
    const file = path.join(folder, 'a-file');
    await writeFile(file, 'x');

    await expect(readyClips(file)).rejects.toThrow('ENOTDIR');
  });
});

describe('checkClips', () => {
  it('is content when each clip is in the folder or on the board', () => {
    expect(() => checkClips(CLIPS.slice(0, -3), NAMES.slice(-3))).not.toThrow();
  });

  it('names the clips that are nowhere, before a thread takes their place', () => {
    expect(() => checkClips([], others)).toThrow(
      `Film these on Docker first, with --film: ${first}`
    );
  });
});
