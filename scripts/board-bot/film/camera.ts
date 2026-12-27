/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, rename, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { pictureList, type Picture } from './pictures';

import type { Page } from '@playwright/test';

/** The largest clip the owner asked for. */
const MOST_BYTES = 3 * 1024 * 1024;
/** From sharp to less so: the first that fits is kept. */
const QUALITIES = [22, 26, 30, 34, 38] as const;
const PICTURES_A_SECOND = 25;
const LAST_LOOK_SECONDS = 2;

/** Runs ffmpeg. @throws When it is not installed, or fails. */
const runFfmpeg = (args: readonly string[]): Promise<void> =>
  new Promise((resolve, reject) => {
    const program = spawn('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args], {
      stdio: ['ignore', 'ignore', 'pipe'],
    });
    let said = '';
    program.stderr.on('data', (chunk: Buffer) => {
      said += chunk.toString();
    });
    program.once('error', reject);
    program.once('exit', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`ffmpeg failed: ${said.slice(-300)}`));
    });
  });

/** Checks that ffmpeg is here, before an hour goes into what it is needed for. */
export const checkCamera = (): Promise<void> => runFfmpeg(['-version']);

/** The caret stays where it is: a clip shows somebody writing. */
const takePicture = (page: Page): Promise<Buffer> =>
  page.screenshot({ type: 'jpeg', quality: 92, caret: 'initial' });

/** How long a time-lapse may be, in seconds. What it shows is sped up, or slowed down, to that. */
export interface Fit {
  least: number;
  most: number;
}

/** Runs the pictures at the speed that fits, and stays on the last for a moment. */
const fitted = ({ least, most }: Fit, lasted: number): string => {
  const seconds = Math.min(Math.max(lasted, least), most) - LAST_LOOK_SECONDS;
  const stay = `tpad=stop_mode=clone:stop_duration=${LAST_LOOK_SECONDS}`;
  return `setpts=PTS*${(seconds / lasted).toFixed(6)},fps=${PICTURES_A_SECOND},${stay}`;
};

/** A film: pictures in a folder of their own, and the clip they become. */
export interface Film {
  /** Takes one picture. */
  snap: (page: Page) => Promise<void>;
  /**
   * Takes one picture after another until it is stopped, some thirty a second.
   * The browser's own recorder shows a phone at half its sharpness.
   */
  roll: (page: Page) => () => Promise<void>;
  /** Makes an mp4 every browser plays, as sharp as the size allows. */
  develop: (target: string, fit?: Fit) => Promise<void>;
}

const filmIn = (folder: string): Film => {
  const pictures: Picture[] = [];
  let endedAt = 0;

  const keep = async (picture: Buffer): Promise<void> => {
    const at = Date.now();
    const file = `${String(pictures.length).padStart(5, '0')}.jpeg`;
    await writeFile(path.join(folder, file), picture);
    pictures.push({ file, at });
  };

  return {
    snap: async (page) => {
      await keep(await takePicture(page));
      endedAt = Date.now();
    },

    roll: (page) => {
      let isRolling = true;
      const rolling = (async (): Promise<void> => {
        while (isRolling) await keep(await takePicture(page));
      })();
      // Heard when the film is stopped. Until then nobody would, and Node would end the run.
      rolling.catch(() => undefined);
      return async () => {
        isRolling = false;
        await rolling;
        endedAt = Date.now();
      };
    },

    develop: async (target, fit) => {
      const list = path.join(folder, 'pictures.txt');
      await writeFile(list, pictureList(pictures, endedAt));
      const lasted = (endedAt - (pictures.at(0)?.at ?? endedAt)) / 1000;
      const filter = fit ? fitted(fit, lasted) : `fps=${PICTURES_A_SECOND}`;
      await mkdir(path.dirname(target), { recursive: true });
      // Not under its own name until it is whole: a file by that name counts as filmed.
      const draft = `${target}.part`;
      for (const quality of QUALITIES) {
        await runFfmpeg([
          ...['-f', 'concat', '-safe', '0', '-i', list],
          ...['-vf', filter, '-c:v', 'libx264', '-preset', 'slow'],
          ...['-crf', String(quality), '-pix_fmt', 'yuv420p', '-movflags', '+faststart'],
          ...['-an', '-f', 'mp4', draft],
        ]);
        if ((await stat(draft)).size <= MOST_BYTES) break;
      }
      await rename(draft, target);
    },
  };
};

/** A film to shoot, whose pictures are gone once `shoot` is done with it. */
export const withFilm = async (shoot: (film: Film) => Promise<void>): Promise<void> => {
  const folder = await mkdtemp(path.join(tmpdir(), 'board-bot-film-'));
  try {
    await shoot(filmIn(folder));
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
};
