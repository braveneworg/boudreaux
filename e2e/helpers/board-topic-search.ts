/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { expect } from '@playwright/test';

import { boardTopicStrips, gotoBoard } from './board';

import type { Page } from '@playwright/test';

interface SearchedBoardInput {
  /** The window's size. */
  size: { width: number; height: number };
  /** Where the board opens. Where one column fits, the list shows only at the board's own address. */
  path: string;
  /** What the topic list is narrowed to: a stamp only the spec's own topics carry. */
  search: string;
  /** How many topics carry it. */
  topicCount: number;
}

/**
 * The board in a window of this size, its topic list narrowed to a spec's
 * own topics, so another spec's topics do not change what the list holds.
 *
 * It waits for the search's own answer: the list may hold those topics
 * before the search is asked for, and counting them then would be no wait
 * at all.
 */
export const openBoardSearchedFor = async (
  page: Page,
  { size, path, search, topicCount }: SearchedBoardInput
): Promise<void> => {
  await page.setViewportSize(size);
  await gotoBoard(page, path);
  const searched = page.waitForResponse(
    (response) => response.url().includes(`search=${search}`) && response.ok()
  );
  await page.getByRole('searchbox', { name: 'Search topics' }).fill(search);
  await searched;
  await expect(boardTopicStrips(page)).toHaveCount(topicCount);
};
