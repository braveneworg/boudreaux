/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { expect, test } from '../fixtures/base.fixture';
import {
  boardTopicLink,
  boardTopicPath,
  confirmBoardQuestion,
  deleteBoardUsers,
  gotoBoard,
  openBoardPageAs,
  seedBoardTopic,
  writeInBoardEditor,
} from '../helpers/board';
import { BOARD_PICTURE_ADDRESS, attachToBoard, insertBoardPicture } from '../helpers/board-media';
import { scrollBoardMessagesAsReader } from '../helpers/board-topic-pane';
import { database } from '../helpers/e2e-database';
import { createStampedUser } from '../helpers/stamped-user';

import type { StampedUser } from '../helpers/stamped-user';
import type { Locator, Page } from '@playwright/test';

/**
 * A topic whose description holds a picture and audio (ADR-0039), end to
 * end: the topic is listed at once, and what it says about itself waits for
 * a moderator as a message would. The upload and the re-encode are the
 * local ones, so this asserts what is shown to whom, never how it looks.
 */

const STAMP = randomUUID().slice(0, 8);
const TITLE = `E2E lathe cuts ${STAMP}`;
const WORDS = `One of a kind, run ${STAMP}.`;
const ALT = 'A clear lathe cut';
const SONG = { name: 'demo.mp3', mimeType: 'audio/mpeg', buffer: Buffer.from('e2e audio') };

let member: StampedUser | undefined;
let moderator: StampedUser | undefined;
let openTopicId = '';

const about = (page: Page): Locator => page.getByRole('region', { name: 'About this topic' });

test.beforeAll(async () => {
  member = await createStampedUser({ handle: `e2edescfan${STAMP}`, name: 'E2E Fan' });
  moderator = await createStampedUser({ handle: `e2edescmod${STAMP}`, name: 'E2E Mod' });
  await database.create('boardMember', { userId: moderator.id, role: 'MODERATOR' });
  // As a moderator's "Let attach" leaves a member: what they attach is held.
  await database.create('boardMember', {
    userId: member.id,
    attachAllowedAt: new Date(),
    attachAllowedBy: moderator.id,
  });
  openTopicId = await seedBoardTopic({
    creatorId: moderator.id,
    title: `E2E open already ${STAMP}`,
    messages: [{ authorId: moderator.id, text: `Said before, run ${STAMP}.` }],
  });
});

test.afterAll(async () => {
  // Deleting a user takes their topics, pictures and attachments with it.
  await deleteBoardUsers([member, moderator]);
});

test('a description with a picture and audio waits for a moderator; its topic does not', async ({
  browser,
  page,
}) => {
  test.setTimeout(120_000);
  const name = member?.username ?? '';
  const memberPage = await openBoardPageAs(browser, member);
  const moderatorPage = await openBoardPageAs(browser, moderator);
  let topicPath = '';

  await test.step('a member starts a topic with both in its description', async () => {
    // A topic is open behind the dialog, with an attachment row of its own.
    await gotoBoard(memberPage, boardTopicPath(openTopicId));
    await memberPage.getByRole('button', { name: 'Create', exact: true }).click();
    const dialog = memberPage.getByRole('dialog', { name: 'Start a topic' });
    await dialog.getByLabel('Title').fill(TITLE);
    await writeInBoardEditor(
      memberPage,
      dialog.getByRole('textbox', { name: 'Description' }),
      WORDS
    );
    await attachToBoard(memberPage, SONG, dialog);
    await expect(dialog.getByText('demo.mp3 will be posted with this topic.')).toBeVisible({
      timeout: 30_000,
    });
    await insertBoardPicture(memberPage, ALT);

    await dialog.getByRole('button', { name: 'Create topic' }).click();
    await expect(memberPage.getByRole('heading', { level: 2, name: TITLE })).toBeVisible();
    topicPath = new URL(memberPage.url()).pathname + new URL(memberPage.url()).search;
  });

  await test.step('its creator sees it waiting, with the picture and the audio', async () => {
    await expect(about(memberPage).getByText('Awaiting approval')).toBeVisible();
    await expect(about(memberPage).getByText(WORDS)).toBeVisible();
    await expect(about(memberPage).getByRole('img', { name: ALT })).toHaveAttribute(
      'src',
      BOARD_PICTURE_ADDRESS
    );
    await expect(about(memberPage).getByLabel(`Audio from ${name}`)).toBeVisible();
  });

  await test.step('a guest finds the topic, and nothing of what waits', async () => {
    await gotoBoard(page, topicPath);

    await expect(page.getByRole('heading', { level: 2, name: TITLE })).toBeVisible();
    await expect(boardTopicLink(page, TITLE)).toBeVisible();
    await expect(about(page)).toBeHidden();
    await expect(page.getByText(WORDS)).toBeHidden();
  });

  await test.step('a moderator approves it from the topic', async () => {
    await gotoBoard(moderatorPage, topicPath);
    // Approve is under the fold of a list that opened at its top. A click
    // scrolls it into view, and the page does not take that for a reader's
    // scroll: it draws the topic over the list, with the button the click
    // holds behind it. So the moderator turns the wheel first, as a reader
    // with a mouse does, and the topic is not drawn over what they reach for.
    await scrollBoardMessagesAsReader(moderatorPage);
    await about(moderatorPage).getByRole('button', { name: 'Approve' }).click();
    await expect(
      moderatorPage.getByRole('alertdialog', { name: 'Approve this description?' })
    ).toBeVisible();
    await confirmBoardQuestion(moderatorPage, 'Approve');

    await expect(about(moderatorPage).getByText('Awaiting approval')).toBeHidden();
  });

  await test.step('everyone reads, sees and hears it, and it is no message of the list', async () => {
    // The guest has had the topic open since before it was approved. On a
    // board that keeps changing it is read again every thirty seconds.
    await expect(about(page).getByText(WORDS)).toBeVisible({ timeout: 40_000 });
    await expect(about(page).getByRole('img', { name: ALT })).toHaveAttribute(
      'src',
      /media\/submissions\//
    );
    await expect(about(page).getByLabel(`Audio from ${name}`)).toBeVisible();
    await expect(page.getByRole('article').filter({ hasText: WORDS })).toHaveCount(0);
  });

  await memberPage.context().close();
  await moderatorPage.context().close();
});
