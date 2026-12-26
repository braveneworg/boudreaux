/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { expect } from '@playwright/test';

import { confirmBoardQuestion } from './board';

import type { Locator, Page } from '@playwright/test';

/** One white pixel. */
const FLYER = {
  name: 'flyer.png',
  mimeType: 'image/png',
  buffer: Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=',
    'base64'
  ),
};

/** The board address a picture that is not public is read from. */
export const BOARD_PICTURE_ADDRESS =
  /^\/api\/board\/pictures\/[a-f0-9]{24}\/file\?part=(copy|card)$/;

/** Upload a picture with the open editor's Picture tool, and put it beside the text. */
export const insertBoardPicture = async (page: Page, alt: string): Promise<void> => {
  await page.getByRole('button', { name: 'Picture', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Add a picture' });
  const chooser = dialog.getByRole('button', { name: /Choose a picture/ });
  const agreement = dialog.getByRole('switch');
  // The dialog first reads whether the member has accepted the upload agreement.
  await expect(chooser.and(page.locator(':enabled')).or(agreement).first()).toBeVisible();
  if (await agreement.isVisible()) {
    await agreement.click();
  }
  await expect(chooser).toBeEnabled();
  await dialog.getByLabel('Picture to add').setInputFiles(FLYER);
  await dialog.getByLabel('What it shows').fill(alt);
  await dialog.getByText('Text on the left').click();
  await expect(dialog.getByText('Ready to insert.')).toBeVisible({ timeout: 30_000 });
  await dialog.getByRole('button', { name: 'Insert picture' }).click();
  await expect(dialog).toBeHidden();
};

interface AttachedFile {
  name: string;
  mimeType: string;
  buffer: Buffer;
}

/**
 * Pick a file in the attachment row on screen and accept the upload
 * agreement for it. The button takes no file until the page has read the
 * member's draft, and by then the page answers: a file set before that is
 * lost without a trace.
 *
 * @param row - What holds the row: the form that starts a topic has one of
 *   its own, over the composer's.
 */
export const attachToBoard = async (
  page: Page,
  file: AttachedFile,
  row: Page | Locator = page
): Promise<void> => {
  await expect(row.getByRole('button', { name: 'Attach video or audio' })).toBeEnabled();
  await row.getByLabel('File to attach').setInputFiles(file);

  await expect(page.getByRole('alertdialog', { name: 'Before you attach a file' })).toBeVisible();
  await confirmBoardQuestion(page, 'Agree and attach');
};
