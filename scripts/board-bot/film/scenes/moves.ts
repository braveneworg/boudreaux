/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { REENCODE_MS } from '../../browser/topic-page';

import type { Stage } from '../stage';
import type { Locator, Page } from '@playwright/test';

/** What several scenes do, told in the words of the board. */

export const topicStrips = (page: Page): Locator => page.locator('[data-board-topic]');

export const messageRows = (page: Page): Locator => page.locator('[data-board-message]');

/** The field that starts a thread in the open topic. */
export const messageField = (page: Page): Locator =>
  page.getByRole('textbox', { name: /^Message / });

/** Opens a topic from the list, counted from the top. */
export const openTopic = async ({ page, hand }: Stage, position: number): Promise<void> => {
  await hand.press(topicStrips(page).nth(position).getByRole('link').first());
  await messageRows(page).last().waitFor();
  await hand.rest(700);
};

/** Writes in the open topic's field and sends it. */
export const post = async ({ page, hand }: Stage, words: string): Promise<void> => {
  await hand.press(messageField(page));
  await hand.write(words);
  await hand.rest(500);
  await hand.press(page.getByRole('button', { name: 'Send', exact: true }));
  await messageField(page).filter({ hasNotText: /\S/ }).waitFor();
  await hand.rest(900);
};

/** Answers the board's question before it acts. */
export const agree = async ({ page, hand }: Stage, button: string): Promise<void> => {
  const question = page.getByRole('alertdialog');
  await question.waitFor();
  await hand.rest(900);
  await hand.press(question.getByRole('button', { name: button, exact: true }));
  await question.waitFor({ state: 'hidden' });
  await hand.rest(700);
};

/** Puts a picture in the message being written, with words for those who cannot see it. */
export const addPicture = async ({ page, hand, drawing }: Stage): Promise<void> => {
  await hand.press(page.getByRole('button', { name: 'Picture', exact: true }).last());
  const dialog = page.getByRole('dialog', { name: 'Add a picture' });
  const chooser = dialog.getByRole('button', { name: /Choose a picture/ });
  const agreement = dialog.getByRole('switch');
  await chooser.and(page.locator(':enabled')).or(agreement).first().waitFor();
  if (await agreement.isVisible()) await hand.press(agreement);
  // The file window belongs to the computer, not the page: it is pointed at, and passed over.
  await hand.point(chooser);
  await dialog.getByLabel('Picture to add').setInputFiles(drawing);
  await hand.press(dialog.getByLabel('What it shows'));
  await hand.write(drawing.alt);
  await dialog.getByText('Ready to insert.').waitFor({ timeout: REENCODE_MS });
  await hand.rest(500);
  await hand.press(dialog.getByRole('button', { name: 'Insert picture' }));
  await dialog.waitFor({ state: 'hidden' });
  await hand.rest(700);
};
