/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { expect, test } from '../fixtures/base.fixture';
import {
  BOARD_LONG_AGO,
  boardMessageRow,
  boardMessages,
  boardTopicPath,
  confirmBoardQuestion,
  deleteBoardUsers,
  gotoBoard,
  openBoardModeratorMenu,
  openBoardPageAs,
  seedBoardReply,
  seedBoardTopic,
} from '../helpers/board';
import { database } from '../helpers/e2e-database';
import { createStampedUser } from '../helpers/stamped-user';

import type { StampedUser } from '../helpers/stamped-user';

/**
 * The board's moderation and its announcements: a message with a link is
 * held until a moderator approves it, a moderator removes a member and
 * their messages go with them until the moderator lets them back, and an
 * announcement is new until it is read.
 *
 * Every user is a stamped user of this run: a moderator's role, a removal
 * and a read mark are state no other spec may see on a seeded user.
 */

const STAMP = randomUUID().slice(0, 8);
const TOPIC_TITLE = `E2E hand-numbered ${STAMP}`;
const OPENING_LINE = `Mine is 112 of 300, run ${STAMP}.`;
const ROWDY_LINE = `Nobody asked, run ${STAMP}.`;
const ANSWER_TO_ROWDY = `Be kind, run ${STAMP}.`;

const LINK_LINE = `Here is the insert, run ${STAMP}:`;
const LINK_URL = `https://example.com/insert-${STAMP}`;

const ANNOUNCEMENT = `Doors moved to seven, run ${STAMP}.`;
// As an admin's announcement is stored: with the line a text message carries.
const SENT_ANNOUNCEMENT = `${ANNOUNCEMENT}\n\nOpt out: https://fakefourrecords.com/profile`;

let starter: StampedUser | undefined;
let member: StampedUser | undefined;
let moderator: StampedUser | undefined;
let rowdy: StampedUser | undefined;
let reader: StampedUser | undefined;
let topicId = '';

test.beforeAll(async () => {
  starter = await createStampedUser({ handle: `e2estart${STAMP}`, name: 'E2E Starter' });
  member = await createStampedUser({ handle: `e2emember${STAMP}`, name: 'E2E Member' });
  moderator = await createStampedUser({ handle: `e2emod${STAMP}`, name: 'E2E Moderator' });
  rowdy = await createStampedUser({ handle: `e2erowdy${STAMP}`, name: 'E2E Rowdy' });
  reader = await createStampedUser({ handle: `e2ereader${STAMP}`, name: 'E2E Reader' });
  await database.create('boardMember', { userId: moderator.id, role: 'MODERATOR' });
  topicId = await seedBoardTopic({
    creatorId: starter.id,
    title: TOPIC_TITLE,
    messages: [
      { authorId: starter.id, text: OPENING_LINE },
      { authorId: rowdy.id, text: ROWDY_LINE },
    ],
  });
  await seedBoardReply({
    topicId,
    parentText: ROWDY_LINE,
    authorId: starter.id,
    text: ANSWER_TO_ROWDY,
  });
  await database.create('smsBlast', {
    message: SENT_ANNOUNCEMENT,
    sentById: moderator.id,
    sentByEmail: `e2emod${STAMP}@example.invalid`,
    recipientCount: 0,
    sentCount: 0,
    failedCount: 0,
    createdAt: BOARD_LONG_AGO,
  });
});

test.afterAll(async () => {
  if (moderator) {
    await database.purge('smsBlast', { sentById: moderator.id });
  }
  await deleteBoardUsers([starter, member, moderator, rowdy, reader]);
});

test('a message with a link waits for a moderator, and is public once approved', async ({
  browser,
  page,
}) => {
  test.setTimeout(120_000);
  const memberPage = await openBoardPageAs(browser, member);
  const moderatorPage = await openBoardPageAs(browser, moderator);

  await test.step('its author is told it waits, and who can see it', async () => {
    await gotoBoard(memberPage, boardTopicPath(topicId));
    const field = memberPage.getByRole('textbox', { name: `Message ${TOPIC_TITLE}` });
    await field.click();
    // The space after the address is what turns it into a link.
    await memberPage.keyboard.type(`${LINK_LINE} ${LINK_URL} `);
    await expect(field.getByRole('link', { name: LINK_URL })).toBeVisible();
    await memberPage.getByRole('button', { name: 'Send', exact: true }).click();

    const held = boardMessageRow(memberPage, LINK_LINE);
    await expect(held.getByText('Awaiting approval')).toBeVisible();
    await expect(
      held.getByText(
        'Has a link. Only you and moderators can see this until a moderator approves it.'
      )
    ).toBeVisible();
  });

  await test.step('nobody else sees it', async () => {
    await gotoBoard(page, boardTopicPath(topicId));

    await expect(boardMessages(page).getByText(OPENING_LINE)).toBeVisible();
    await expect(boardMessages(page).getByText(LINK_LINE)).toBeHidden();
  });

  await test.step('a moderator finds it awaiting approval, and approves it', async () => {
    await gotoBoard(moderatorPage);
    const menu = await openBoardModeratorMenu(moderatorPage);
    await menu.getByRole('link', { name: /^Awaiting approval, \d+ messages?$/ }).click();
    await expect(
      moderatorPage.getByRole('heading', { level: 2, name: 'Awaiting approval' })
    ).toBeVisible();

    const queued = moderatorPage.getByRole('article').filter({ hasText: LINK_LINE });
    await queued.getByRole('button', { name: 'Approve' }).click();
    await confirmBoardQuestion(moderatorPage, 'Approve');

    await expect(queued).toBeHidden();
  });

  await test.step('it is public, and its link is a safe one', async () => {
    await gotoBoard(page, boardTopicPath(topicId));

    const link = boardMessages(page).getByRole('link', { name: LINK_URL });
    await expect(link).toHaveAttribute('href', LINK_URL);
    await expect(link).toHaveAttribute('target', '_blank');
    await expect(link).toHaveAttribute('rel', 'noopener noreferrer nofollow');
  });

  await memberPage.context().close();
  await moderatorPage.context().close();
});

test('a moderator removes a member, whose messages are hidden, and lets them back', async ({
  browser,
  page,
}) => {
  test.setTimeout(120_000);
  const moderatorPage = await openBoardPageAs(browser, moderator);
  const rowdyPage = await openBoardPageAs(browser, rowdy);
  const name = rowdy?.username ?? '';

  await test.step('the moderator is asked first, then told it is done', async () => {
    await gotoBoard(moderatorPage, boardTopicPath(topicId));
    await boardMessageRow(moderatorPage, ROWDY_LINE)
      .getByRole('button', { name: `Kick ${name} from the board` })
      .click();
    await moderatorPage
      .getByRole('alertdialog', { name: `Remove ${name} from the board?` })
      .getByRole('button', { name: 'Remove from the board' })
      .click();

    await expect(moderatorPage.getByText(`${name} was removed from the board.`)).toBeVisible();
  });

  await test.step('a visitor finds the message hidden, and the answer to it still there', async () => {
    await gotoBoard(page, boardTopicPath(topicId));

    const hidden = boardMessageRow(
      page,
      'This message is hidden: its author was removed from the board.'
    );
    await hidden.getByRole('button', { name: '1 reply' }).click();
    await expect(hidden.getByText(ANSWER_TO_ROWDY)).toBeVisible();
    await expect(boardMessages(page).getByText(ROWDY_LINE)).toBeHidden();
  });

  await test.step('the member can still read, and is told why they cannot write', async () => {
    await gotoBoard(rowdyPage, boardTopicPath(topicId));

    await expect(boardMessages(rowdyPage).getByText(OPENING_LINE)).toBeVisible();
    await expect(
      rowdyPage.getByText('You were removed from the message board. You can still read it.')
    ).toBeVisible();
  });

  await test.step('the moderator finds them among the removed, and lets them back', async () => {
    await gotoBoard(moderatorPage);
    const menu = await openBoardModeratorMenu(moderatorPage);
    await menu.getByRole('link', { name: 'Removed members' }).click();
    await expect(
      moderatorPage.getByRole('heading', { level: 1, name: 'Removed members' })
    ).toBeVisible();
    const row = moderatorPage
      .getByRole('list', { name: 'Removed from the board' })
      .getByRole('listitem')
      .filter({ hasText: name });
    await expect(
      moderatorPage.locator('[data-hydrated="true"]').filter({ has: row })
    ).toBeVisible();
    await row.getByRole('button', { name: `Let ${name} back on the board` }).click();

    await expect(moderatorPage.getByText(`${name} is back on the board.`)).toBeVisible();
    await expect(row).toBeHidden();
  });

  await test.step('they can write again, and what they wrote is back', async () => {
    await gotoBoard(rowdyPage, boardTopicPath(topicId));

    await expect(rowdyPage.getByRole('textbox', { name: `Message ${TOPIC_TITLE}` })).toBeVisible();
    await expect(boardMessages(rowdyPage).getByText(ROWDY_LINE)).toBeVisible();
  });

  await test.step('a member who is not a moderator is shown no such page', async () => {
    await rowdyPage.goto('/community/removed-members');

    await expect(rowdyPage.getByRole('img', { name: 'page not found' })).toBeVisible();
  });

  await moderatorPage.context().close();
  await rowdyPage.context().close();
});

test('an announcement is new until its reader opens the announcements', async ({ browser }) => {
  test.setTimeout(120_000);
  const page = await openBoardPageAs(browser, reader);
  const readerId = reader?.id ?? '';
  const announcement = page.getByRole('listitem').filter({ hasText: ANNOUNCEMENT });

  // The topics column has no link to the announcements: they open by their address.
  await test.step('it is marked new when the announcements are first opened', async () => {
    await gotoBoard(page, '/community?view=announcements');

    await expect(page.getByRole('heading', { level: 2, name: 'Announcements' })).toBeVisible();
    await expect(announcement.getByText('New', { exact: true })).toBeVisible();
  });

  await test.step('it reads as the admin wrote it, without the text message’s opt-out line', async () => {
    await expect(announcement).not.toContainText('Opt out');
  });

  await test.step('the visit is stored, and it is not new the next time', async () => {
    await expect
      .poll(async () => {
        const standing = await database.findOne('boardMember', { userId: readerId });
        return standing?.announcementsReadAt ?? null;
      })
      .not.toBeNull();
    await gotoBoard(page, '/community?view=announcements');

    await expect(announcement).toBeVisible();
    await expect(announcement.getByText('New', { exact: true })).toBeHidden();
  });

  await page.context().close();
});
