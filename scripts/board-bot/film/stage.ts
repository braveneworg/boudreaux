/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { showCaption } from './overlay';

import type { ToolDatabase } from '../../database/open-database';
import type { Desk } from '../browser/desk';
import type { PostedFile } from '../browser/topic-page';
import type { Hand } from './hand';
import type { Page } from '@playwright/test';

/** What a scene is played with, in front of the camera. */
export interface Stage {
  page: Page;
  hand: Hand;
  /** Says what is going on, and leaves time to read it. */
  tell: (words: string) => Promise<void>;
  /** The desk, for the link a bot is sent. */
  desk: Desk;
  /** A picture to post, drawn for this scene. */
  drawing: PostedFile;
}

/** What a scene is made ready with, before the camera runs. */
export interface Props {
  desk: Desk;
  database: ToolDatabase;
}

/** One clip: who is at the page, where it starts, and what happens. */
export interface Scene {
  /** The bot at the page, or nobody yet. */
  as: string | null;
  /** Where it starts: the board, unless `ready` says otherwise. */
  path?: string;
  /** Sees to what has to be there, and answers where to start if that depends on it. */
  ready?: (props: Props) => Promise<string | void>;
  play: (stage: Stage) => Promise<void>;
}

/** Long enough to read a caption of so many letters aloud. */
const readingTime = (words: string): number => Math.max(1600, words.length * 55);

/** Shows words over a page, and waits until they are read. */
export const tellOn =
  (page: Page) =>
  async (words: string): Promise<void> => {
    await showCaption(page, words);
    await page.waitForTimeout(readingTime(words));
  };
