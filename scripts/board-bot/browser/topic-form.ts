/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { boardCategoryLabel } from '@/lib/constants/board-categories';

import type { PlannedTopic } from '../plan/topics';
import type { Page } from '@playwright/test';

type Written = Pick<PlannedTopic, 'title' | 'description' | 'category' | 'tags'>;

/** Starts a topic with the board's own form, and waits until the board has it. */
export const startTopic = async (
  page: Page,
  { title, description, category, tags }: Written
): Promise<void> => {
  await page.getByRole('button', { name: 'Create', exact: true }).click();
  const form = page.getByRole('dialog', { name: 'Start a topic' });
  await form.getByLabel('Title').fill(title);
  await form.getByRole('textbox', { name: /description/i }).click();
  await page.keyboard.insertText(description);
  // The list shows a page of categories at a time: the one wanted is searched for.
  const label = boardCategoryLabel(category);
  await form.getByRole('combobox', { name: 'Category' }).click();
  await page.getByRole('combobox', { name: 'Search categories' }).fill(label);
  await page.getByRole('option', { name: label, exact: true }).click();
  await form.getByLabel('Tags').fill(tags.join(', '));
  await form.getByRole('button', { name: 'Create topic' }).click();
  await form.waitFor({ state: 'hidden' });
};
