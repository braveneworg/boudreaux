/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { expect, test } from '../fixtures/base.fixture';
import {
  boardMessageRow,
  boardMessages,
  boardTopicPath,
  confirmBoardQuestion,
  deleteBoardUsers,
  gotoBoard,
  openBoardPageAs,
  seedBoardTopic,
  writeInBoardEditor,
} from '../helpers/board';
import { database } from '../helpers/e2e-database';
import { createStampedUser } from '../helpers/stamped-user';

import type { StampedUser } from '../helpers/stamped-user';
import type { Locator, Page } from '@playwright/test';

/**
 * Pictures in messages (ADR-0039), end to end: a member's waits for a
 * moderator, whose yes can make the member a super user, and the next one
 * does not wait. The upload goes to the local sink and the re-encode is the
 * local adapter's, so this asserts where a picture is read from and who is
 * answered, never what it looks like.
 */

const STAMP = randomUUID().slice(0, 8);
const TOPIC_TITLE = `E2E show flyers ${STAMP}`;
const OPENING_LINE = `Post your flyers, run ${STAMP}.`;
const FIRST_LINE = `Basement show in Hamden, run ${STAMP}.`;
const SECOND_LINE = `The next one, run ${STAMP}.`;

// One white pixel.
const FLYER = {
  name: 'flyer.png',
  mimeType: 'image/png',
  buffer: Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=',
    'base64'
  ),
};
// The board address a picture that is not public is read from.
const BOARD_ADDRESS = /^\/api\/board\/pictures\/[a-f0-9]{24}\/file\?part=(copy|card)$/;

let starter: StampedUser | undefined;
let member: StampedUser | undefined;
let moderator: StampedUser | undefined;
let topicId = '';

const picture = (row: Locator, alt: string): Locator => row.getByRole('img', { name: alt });

/** Write a message with a picture in it, and send it. */
const postPicture = async (page: Page, text: string, alt: string): Promise<void> => {
  await writeInBoardEditor(
    page,
    page.getByRole('textbox', { name: `Message ${TOPIC_TITLE}` }),
    text
  );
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
  await page.getByRole('button', { name: 'Send', exact: true }).click();
};

test.beforeAll(async () => {
  starter = await createStampedUser({ handle: `e2epicstart${STAMP}`, name: 'E2E Starter' });
  member = await createStampedUser({ handle: `e2epicfan${STAMP}`, name: 'E2E Fan' });
  moderator = await createStampedUser({ handle: `e2epicmod${STAMP}`, name: 'E2E Mod' });
  await database.create('boardMember', { userId: moderator.id, role: 'MODERATOR' });
  topicId = await seedBoardTopic({
    creatorId: starter.id,
    title: TOPIC_TITLE,
    messages: [{ authorId: starter.id, text: OPENING_LINE }],
  });
});

test.afterAll(async () => {
  // Deleting a user takes their pictures with it.
  await deleteBoardUsers([starter, member, moderator]);
});

test('a member’s picture waits, and its approval can make them a super user', async ({
  browser,
  page,
}) => {
  test.setTimeout(120_000);
  const name = member?.username ?? '';
  const memberPage = await openBoardPageAs(browser, member);
  const moderatorPage = await openBoardPageAs(browser, moderator);
  let boardAddress = '';

  await test.step('it is held, and read from a board address by its author', async () => {
    await gotoBoard(memberPage, boardTopicPath(topicId));
    await postPicture(memberPage, FIRST_LINE, 'A hand-drawn flyer');

    const held = boardMessageRow(memberPage, FIRST_LINE);
    await expect(
      held.getByText(
        'Has a picture. Only you and moderators can see this until a moderator approves it.'
      )
    ).toBeVisible();
    await expect(picture(held, 'A hand-drawn flyer')).toHaveAttribute('src', BOARD_ADDRESS);
    boardAddress = (await picture(held, 'A hand-drawn flyer').getAttribute('src')) ?? '';
  });

  await test.step('nobody else is told it exists', async () => {
    const asGuest = await page.request.get(boardAddress, { maxRedirects: 0 });
    expect(asGuest.status()).toBe(404);

    await gotoBoard(page, boardTopicPath(topicId));
    await expect(boardMessages(page).getByText(OPENING_LINE)).toBeVisible();
    await expect(boardMessages(page).getByText(FIRST_LINE)).toBeHidden();
  });

  await test.step('a moderator approves it, and makes its author a super user', async () => {
    await gotoBoard(moderatorPage, boardTopicPath(topicId));
    const held = boardMessageRow(moderatorPage, FIRST_LINE);
    await held.getByRole('button', { name: 'Approve' }).click();
    await moderatorPage
      .getByRole('alertdialog')
      .getByRole('switch', { name: `Make ${name} a super user` })
      .click();
    await confirmBoardQuestion(moderatorPage, 'Approve');

    await expect(held.getByText('Awaiting approval')).toBeHidden();
    await expect(moderatorPage.getByText(`${name} is now a super user.`)).toBeVisible();
  });

  await test.step('it is public, and not from the board’s own address', async () => {
    await gotoBoard(page, boardTopicPath(topicId));

    const posted = picture(boardMessageRow(page, FIRST_LINE), 'A hand-drawn flyer');
    await expect(posted).toHaveAttribute('src', /media\/submissions\//);
  });

  await test.step('the next picture is public the moment it is posted', async () => {
    await gotoBoard(memberPage, boardTopicPath(topicId));
    await postPicture(memberPage, SECOND_LINE, 'The second flyer');

    const posted = boardMessageRow(memberPage, SECOND_LINE);
    await expect(picture(posted, 'The second flyer')).toHaveAttribute(
      'src',
      /media\/submissions\//
    );
    await expect(posted.getByText('Awaiting approval')).toBeHidden();
  });

  await memberPage.context().close();
  await moderatorPage.context().close();
});
