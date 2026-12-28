/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { writeBody } from './editor';
import { pickForUpload, type PickedFile } from './uploads';

import type { Body } from '../plan/body';
import type { Locator, Page } from '@playwright/test';

/** How long a picture or a clip may take to be re-encoded. */
export const REENCODE_MS = 90_000;
/** A run fills each topic with a few hundred messages, thirty to a page. */
const MOST_PAGES = 60;

/** A topic, open in a bot's browser. */
export interface TopicPage {
  /** Posts a message that starts a thread, with a file when there is one. */
  post: (body: Body, file?: PostedFile) => Promise<void>;
  reply: (messageId: string, body: Body) => Promise<void>;
  vote: (messageId: string, value: 1 | -1) => Promise<void>;
  /** Lets a held message through, or removes it. For moderators. */
  decide: (messageId: string, decision: 'approve' | 'remove') => Promise<void>;
  /** Scrolls back until these messages are loaded, or the topic starts. */
  reach: (messageIds: readonly string[]) => Promise<void>;
}

export interface PostedFile extends PickedFile {
  kind: 'picture' | 'clip';
  /** What a picture shows, for those who cannot see it. */
  alt: string;
}

const insertPicture = async (page: Page, file: PostedFile): Promise<void> => {
  await page.getByRole('button', { name: 'Picture', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Add a picture' });
  const chooser = dialog.getByRole('button', { name: /Choose a picture/ });
  const agreement = dialog.getByRole('switch');
  // The dialog first reads whether the bot has accepted the upload agreement.
  await chooser.and(page.locator(':enabled')).or(agreement).first().waitFor();
  if (await agreement.isVisible()) await agreement.click();
  await chooser.and(page.locator(':enabled')).waitFor();
  await dialog.getByLabel('Picture to add').setInputFiles(file);
  await dialog.getByLabel('What it shows').fill(file.alt);
  await dialog.getByText('Ready to insert.').waitFor({ timeout: REENCODE_MS });
  await dialog.getByRole('button', { name: 'Insert picture' }).click();
  await dialog.waitFor({ state: 'hidden' });
};

/**
 * Takes out a clip that was left waiting by a post that failed: the site
 * keeps it for its member, and would send it along with their next message.
 */
const dropLeftover = async (page: Page): Promise<void> => {
  const attach = page.getByRole('button', { name: 'Attach video or audio' });
  const leftover = page.getByRole('button', { name: /^Remove \S+\.mp4$/ });
  // Only those who may attach have either.
  if (!(await attach.or(leftover).first().isVisible())) return;
  await attach.and(page.locator(':enabled')).or(leftover).first().waitFor();
  if (!(await leftover.isVisible())) return;
  await leftover.click();
  await leftover.waitFor({ state: 'hidden' });
};

const attachClip = async (page: Page, file: PostedFile): Promise<void> => {
  const attach = page.getByRole('button', { name: 'Attach video or audio' });
  await attach.and(page.locator(':enabled')).waitFor();
  await page.getByLabel('File to attach').setInputFiles(file);
  const agreement = page.getByRole('alertdialog', { name: 'Before you attach a file' });
  const status = page.getByRole('status').filter({ hasText: file.name });
  await agreement.or(status).first().waitFor();
  if (await agreement.isVisible()) {
    await agreement.getByRole('button', { name: 'Agree and attach' }).click();
  }
  await status.filter({ hasText: 'will be posted with' }).waitFor({ timeout: REENCODE_MS });
};

/** Presses a button that has the site act, and waits until it answered. */
const pressAndWait = async (page: Page, button: Locator): Promise<void> => {
  // Both at once: an answer waited for by itself would fail unheard when the click does.
  const [answer] = await Promise.all([
    page.waitForResponse(
      (response) => response.request().method() === 'POST' && response.url().includes('/community')
    ),
    button.click(),
  ]);
  if (!answer.ok()) throw new Error(`The site answered ${answer.status()}`);
};

/** Sends what is written, and waits until the editor is empty again: it was taken. */
const send = async (page: Page, field: Locator, button: Locator): Promise<void> => {
  const refusal = page.locator('[role="alert"][data-board-flip]');
  await button.click();
  await field.filter({ hasNotText: /\S/ }).or(refusal).first().waitFor();
  if (await refusal.isVisible()) throw new Error(`Refused: ${await refusal.innerText()}`);
};

/** The topic a page is on. `title` names its field. */
export const topicPage = (page: Page, title: string): TopicPage => {
  const list = page.getByRole('list', { name: 'Messages' });
  const scroller = page.locator('[data-board-scroller]').filter({ has: list });
  const rowOf = (id: string): Locator => page.locator(`[data-board-message="${id}"]`);

  const isLoaded = async (ids: readonly string[]): Promise<boolean> => {
    const loaded = await page
      .locator('[data-board-message]')
      .evaluateAll((rows) => rows.map((row) => row.getAttribute('data-board-message')));
    return ids.every((id) => loaded.includes(id));
  };

  return {
    post: async (body, file) => {
      const field = page.getByRole('textbox', { name: `Message ${title}` });
      await dropLeftover(page);
      await writeBody(page, field, body);
      if (file) {
        pickForUpload(page, file);
        await (file.kind === 'picture' ? insertPicture(page, file) : attachClip(page, file));
      }
      await send(page, field, page.getByRole('button', { name: 'Send', exact: true }));
    },

    reply: async (messageId, body) => {
      const row = rowOf(messageId);
      const thread = row.getByRole('group', { name: /^Replies to / });
      if (!(await thread.isVisible())) {
        await row.locator('[data-board-votes] > button[aria-expanded]').first().click();
      }
      const field = thread.getByRole('textbox', { name: /^Reply to / });
      await writeBody(page, field, body);
      await send(page, field, thread.getByRole('button', { name: 'Reply', exact: true }).last());
    },

    vote: (messageId, value) => {
      const name = value === 1 ? /^Thumbs up/ : /^Thumbs down/;
      return pressAndWait(page, rowOf(messageId).getByRole('button', { name }).first());
    },

    decide: async (messageId, decision) => {
      const name = decision === 'approve' ? 'Approve' : 'Remove';
      const question = page.getByRole('alertdialog');
      await rowOf(messageId).getByRole('button', { name, exact: true }).click();
      await pressAndWait(page, question.getByRole('button', { name, exact: true }));
      await question.waitFor({ state: 'hidden' });
    },

    reach: async (messageIds) => {
      const start = page.getByText('This is the start of the topic.');
      for (let pages = 0; pages < MOST_PAGES; pages += 1) {
        if (await isLoaded(messageIds)) return;
        if (await start.isVisible()) return;
        const count = await page.locator('[data-board-message]').count();
        await scroller.evaluate((element) => {
          element.scrollTop = 0;
        });
        await page.locator('[data-board-message]').nth(count).or(start).first().waitFor();
      }
    },
  };
};
