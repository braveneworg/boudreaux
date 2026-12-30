/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { expect } from '@playwright/test';

import { database } from './e2e-database';
import { newStampedUserContext } from './stamped-user';

import type { BoardCategory } from '../../src/lib/constants/board-categories';
import type { StampedUser } from './stamped-user';
import type { Browser, Locator, Page } from '@playwright/test';

/**
 * A fixed day in the past. A row a board spec seeds never sorts ahead of
 * another under Most recent, and its announcement never tops the admin's
 * history, however long the run has been going.
 */
export const BOARD_LONG_AGO = new Date('2001-01-01T00:00:00.000Z');

const MINUTE_MS = 60_000;

/** The board, open on one topic. */
export const boardTopicPath = (topicId: string): string => `/community?topic=${topicId}`;

/** Open a page signed in as a stamped user of this run. */
export const openBoardPageAs = async (
  browser: Browser,
  user: StampedUser | undefined
): Promise<Page> => {
  if (!user) {
    throw new Error('The stamped user was not created');
  }
  const context = await newStampedUserContext(browser, user);
  return context.newPage();
};

/**
 * Wait until the board answers a click. The server sends the board whole,
 * so its buttons are on screen before their handlers are attached, and a
 * click in that gap is lost.
 */
export const expectBoardReady = async (page: Page): Promise<void> => {
  await expect(page.locator('[data-board][data-hydrated="true"]')).toBeVisible();
};

/** Go to a place on the board and wait until it answers a click. */
export const gotoBoard = async (page: Page, path = '/community'): Promise<void> => {
  await page.goto(path);
  await expectBoardReady(page);
};

/** The button over the topics that opens a moderator's menu and shuts it. A member has none. */
export const boardModeratorMenuButton = (page: Page): Locator =>
  page.getByRole('button', { name: /^Moderator menu/ });

/** A moderator's menu: the announcements, the approval queue and the pages off the board. */
export const boardModeratorMenu = (page: Page): Locator =>
  page.getByRole('navigation', { name: 'Moderator menu' });

/** The box a moderator's menu slides open and shut in. */
export const boardModeratorMenuBox = (page: Page): Locator =>
  page.locator('[data-board-panel="topics"] [data-slot="collapsible-content"]');

/** The names of the slides running on a moderator's menu: none once it is open or shut. */
export const boardModeratorMenuSlides = (page: Page): Promise<string[]> =>
  boardModeratorMenuBox(page).evaluate((box) =>
    box
      .getAnimations()
      .map((animation) => (animation instanceof CSSAnimation ? animation.animationName : ''))
  );

/**
 * Open a moderator's menu, which is shut until asked for, and wait until it
 * has slid open. A click on a row the short box still hides scrolls the
 * rows to show it, and the box growing undoes that scroll, so the row can
 * be gone from under the click.
 *
 * @returns The menu, to find a row in.
 */
export const openBoardModeratorMenu = async (page: Page): Promise<Locator> => {
  await boardModeratorMenuButton(page).click();
  const menu = boardModeratorMenu(page);
  await expect(menu).toBeVisible();
  await expect.poll(() => boardModeratorMenuSlides(page)).toEqual([]);

  return menu;
};

/** The open topic's messages. */
export const boardMessages = (page: Page): Locator => page.getByRole('list', { name: 'Messages' });

/** The message of the open topic that holds this text, with its votes and its thread. */
export const boardMessageRow = (page: Page, text: string): Locator =>
  boardMessages(page).getByRole('article').filter({ hasText: text }).first();

/** The strips of the topic list, in its order. */
export const boardTopicStrips = (page: Page): Locator => page.locator('[data-board-topic]');

/** The link of a topic's strip in the topic list: its title. */
export const boardTopicLink = (page: Page, title: string): Locator =>
  page.getByRole('link').filter({ hasText: title });

/** Type into one of the board's editors, and wait until the editor holds it. */
export const writeInBoardEditor = async (
  page: Page,
  field: Locator,
  text: string
): Promise<void> => {
  await field.click();
  await page.keyboard.type(text);
  await expect(field).toContainText(text.trim());
};

interface SeededTopicInput {
  creatorId: string;
  title: string;
  /** The topic's messages, oldest first, each by the user with this id. */
  messages: Array<{ authorId: string; text: string }>;
  tags?: string[];
  category?: BoardCategory;
}

/**
 * Store a topic with messages the public sees, as the board's services
 * would have left them: the bodies as HTML and as text, the topic counting
 * its messages.
 *
 * @returns The topic's id.
 */
export const seedBoardTopic = async ({
  creatorId,
  title,
  messages,
  tags = ['e2e'],
  category = 'VINYL',
}: SeededTopicInput): Promise<string> => {
  const { id } = await database.create('boardTopic', {
    creatorId,
    title,
    description: 'Seeded by an end-to-end spec.',
    category,
    tags,
    accent: 'yellow',
    replyCount: messages.length,
    createdAt: BOARD_LONG_AGO,
  });
  await database.createMany(
    'boardMessage',
    messages.map(({ authorId, text }, index) => ({
      topicId: id,
      authorId,
      bodyHtml: `<p>${text}</p>`,
      bodyText: text,
      createdAt: new Date(BOARD_LONG_AGO.getTime() + index * MINUTE_MS),
    }))
  );

  return id;
};

interface SeededReplyInput {
  topicId: string;
  /** The words of the seeded message that is answered. */
  parentText: string;
  authorId: string;
  text: string;
}

/** Store a reply the public sees under a seeded message, which then counts it. */
export const seedBoardReply = async ({
  topicId,
  parentText,
  authorId,
  text,
}: SeededReplyInput): Promise<void> => {
  const parent = await database.get('boardMessage', { topicId, bodyText: parentText });
  await database.create('boardMessage', {
    topicId,
    authorId,
    parentId: parent.id,
    bodyHtml: `<p>${text}</p>`,
    bodyText: text,
  });
  await database.update('boardMessage', { _id: parent.id }, { replyCount: 1 });
  const { replyCount } = await database.get('boardTopic', { _id: topicId });
  await database.update('boardTopic', { _id: topicId }, { replyCount: replyCount + 1 });
};

/**
 * Say yes to the question the board asks before it approves or removes a
 * message, removes a member, takes a moderator's role back, or sends a
 * report of abuse, and wait until the question has gone.
 *
 * The question stays up until its action has settled, so what the caller
 * reads next is the outcome. Waiting matters for more than timing: while the
 * question is up, everything behind it is hidden from role queries, and a
 * `toBeHidden()` on the page beneath passes without anything having happened.
 *
 * @param confirmLabel - The words on the question's button that goes ahead.
 */
export const confirmBoardQuestion = async (page: Page, confirmLabel: string): Promise<void> => {
  const question = page.getByRole('alertdialog');
  await question.getByRole('button', { name: confirmLabel, exact: true }).click();
  await expect(question).toBeHidden();
};

/**
 * Delete what a board spec's users left: their topics with everything in
 * them, their standing on the board, and the users. Only by the ids this
 * worker created.
 */
export const deleteBoardUsers = async (users: Array<StampedUser | undefined>): Promise<void> => {
  const ids = users.map((user) => user?.id).filter((id): id is string => id !== undefined);
  if (ids.length === 0) {
    return;
  }
  await database.purge('user', { _id: { $in: ids } });
};
