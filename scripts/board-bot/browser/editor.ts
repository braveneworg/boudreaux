/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type { Body, Segment } from '../plan/body';
import type { Locator, Page } from '@playwright/test';

const SHORTCUTS = { bold: 'ControlOrMeta+b', italic: 'ControlOrMeta+i' } as const;

const writeSegment = async ({ keyboard }: Page, segment: Segment): Promise<void> => {
  switch (segment.kind) {
    case 'paragraph':
      await keyboard.press('Enter');
      return;
    case 'link':
      await keyboard.insertText(segment.url);
      // The editor makes a link of an address when a space follows it.
      await keyboard.press('Space');
      return;
    case 'text': {
      const shortcut = segment.mark && SHORTCUTS[segment.mark];
      if (shortcut) await keyboard.press(shortcut);
      await keyboard.insertText(segment.text);
      if (shortcut) await keyboard.press(shortcut);
      return;
    }
    default: {
      const unhandled: never = segment;
      throw new Error(`No way to write ${JSON.stringify(unhandled)}`);
    }
  }
};

/** Writes a message in one of the board's editors, with its marks, links and paragraphs. */
export const writeBody = async (page: Page, field: Locator, body: Body): Promise<void> => {
  await field.click();
  for (const segment of body) await writeSegment(page, segment);
};
