/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import path from 'node:path';

import { goTo, waitForBoard } from '../browser/desk';
import { pickForUpload } from '../browser/uploads';
import { seededRandom } from '../plan/random';
import { CLIPS_FOLDER } from '../run/clips-folder';
import { drawnPicture } from '../run/post-file';
import { withFilm } from './camera';
import { handOf } from './hand';
import { drawOver, waitForOverlay } from './overlay';
import { SCENES } from './scenes';
import { tellOn, type Scene } from './stage';

import type { ToolDatabase } from '../../database/open-database';
import type { Desk, Look } from '../browser/desk';
import type { PlannedClip, Screen } from '../plan/clips';
import type { Page } from '@playwright/test';

/** How each screen is shown: a computer's, and an iPhone SE's. */
export const SCREENS = {
  desktop: { viewport: { width: 1280, height: 720 } },
  phone: {
    viewport: { width: 375, height: 667 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  },
} as const satisfies Record<Screen, Look['options']>;

/** The shortest a clip may be: one that ends sooner stays on its last picture. */
const LEAST_MS = 20_500;
const LAST_LOOK_MS = 1200;

/** What filming needs from the run around it. */
export interface Studio {
  desk: Desk;
  database: ToolDatabase;
  /** Shows the pictures the bots posted, which a run on Docker keeps on this machine. */
  dress: Look['prepare'];
  /** Says when to start nothing more. */
  signal: AbortSignal;
  say: (line: string) => void;
}

/** A scene, and the page it is played on. */
interface StagedScene {
  scene: Scene;
  page: Page;
}

const rollScene = async (
  studio: Studio,
  { file, screen }: PlannedClip,
  { scene, page }: StagedScene
): Promise<void> => {
  const isTouch = screen === 'phone';
  const drawing = await drawnPicture(seededRandom(file));
  pickForUpload(page, drawing);

  await withFilm(async (film) => {
    const cut = film.roll(page);
    const from = Date.now();
    try {
      await scene.play({
        page,
        desk: studio.desk,
        drawing,
        hand: handOf(page, isTouch),
        tell: tellOn(page),
      });
      await page.waitForTimeout(Math.max(LAST_LOOK_MS, LEAST_MS - (Date.now() - from)));
    } finally {
      await cut();
    }
    await film.develop(path.join(CLIPS_FOLDER, file));
  });
};

/** Films one clip and puts it in the clips folder. @throws When its scene cannot be played. */
export const filmClip = async (studio: Studio, clip: PlannedClip): Promise<void> => {
  const scene = SCENES.get(clip.file);
  if (!scene) throw new Error(`There is no scene for ${clip.file}`);
  const { desk, database, dress } = studio;
  const start = (await scene.ready?.({ desk, database })) ?? scene.path ?? '/community';

  const context = await desk.seat(scene.as, {
    options: { ...SCREENS[clip.screen], reducedMotion: 'no-preference' },
    prepare: dress,
  });
  try {
    const page = await context.newPage();
    await drawOver(page, clip.screen === 'desktop');
    await goTo(page, start);
    await waitForBoard(page);
    // Its headings and faces come from the internet: a clip without them is no use.
    await waitForOverlay(page);
    await page.waitForTimeout(350);
    await rollScene(studio, clip, { scene, page });
  } finally {
    await context.close();
  }
};
