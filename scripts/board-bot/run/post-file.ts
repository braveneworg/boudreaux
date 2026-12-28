/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { readFile } from 'node:fs/promises';
import path from 'node:path';

import sharp from 'sharp';

import { drawing } from './drawings';

import type { PostedFile } from '../browser/topic-page';
import type { SeededRandom } from '../plan/random';
import type { ThreadContent } from '../plan/threads';

/** A picture, drawn anew. */
export const drawnPicture = async (random: SeededRandom): Promise<PostedFile> => {
  const { svg, alt } = drawing(random);
  const buffer = await sharp(Buffer.from(svg)).png().toBuffer();
  return { kind: 'picture', name: 'drawing.png', mimeType: 'image/png', buffer, alt };
};

/** Where files come from: a folder of clips, and what draws the pictures. */
interface FileSources {
  clipsFolder: string;
  random: SeededRandom;
}

/** The file a thread is posted with: a picture drawn for it, a clip from the folder, or none. */
export const fileFor = async (
  content: ThreadContent,
  { clipsFolder, random }: FileSources
): Promise<PostedFile | undefined> => {
  if (content.kind === 'picture') return drawnPicture(random);
  if (content.kind === 'clip') {
    const { file, about } = content.clip;
    const buffer = await readFile(path.join(clipsFolder, file));
    return { kind: 'clip', name: file, mimeType: 'video/mp4', buffer, alt: about };
  }
  return undefined;
};
