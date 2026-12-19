/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { expect } from '@playwright/test';

import { newStampedUserContext } from './stamped-user';

import type { StampedUser } from './stamped-user';
import type { Browser, Locator, Page } from '@playwright/test';
import type { PrismaClient } from '@prisma/client';

/** The E2E database: the Docker container, never a URL from the environment files. */
export const BOARD_E2E_DATABASE_URL =
  process.env.E2E_DATABASE_URL || 'mongodb://localhost:27018/boudreaux-e2e?replicaSet=rs0';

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

/** The open topic's messages. */
export const boardMessages = (page: Page): Locator => page.getByRole('list', { name: 'Messages' });

/** The message of the open topic that holds this text, with its votes and its thread. */
export const boardMessageRow = (page: Page, text: string): Locator =>
  boardMessages(page).getByRole('article').filter({ hasText: text }).first();

/** The topic's strip in the topic list. */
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
}

/**
 * Store a topic with messages the public sees, as the board's services
 * would have left them: the bodies as HTML and as text, the topic counting
 * its messages.
 *
 * @returns The topic's id.
 */
export const seedBoardTopic = async (
  prisma: PrismaClient,
  { creatorId, title, messages }: SeededTopicInput
): Promise<string> => {
  const { id } = await prisma.boardTopic.create({
    data: {
      creatorId,
      title,
      description: 'Seeded by an end-to-end spec.',
      category: 'RECORDS',
      tags: ['e2e'],
      accent: 'yellow',
      replyCount: messages.length,
      createdAt: BOARD_LONG_AGO,
    },
    select: { id: true },
  });
  await prisma.boardMessage.createMany({
    data: messages.map(({ authorId, text }, index) => ({
      topicId: id,
      authorId,
      bodyHtml: `<p>${text}</p>`,
      bodyText: text,
      createdAt: new Date(BOARD_LONG_AGO.getTime() + index * MINUTE_MS),
    })),
  });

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
export const seedBoardReply = async (
  prisma: PrismaClient,
  { topicId, parentText, authorId, text }: SeededReplyInput
): Promise<void> => {
  const parent = await prisma.boardMessage.findFirstOrThrow({
    where: { topicId, bodyText: parentText },
    select: { id: true },
  });
  await prisma.boardMessage.create({
    data: { topicId, authorId, parentId: parent.id, bodyHtml: `<p>${text}</p>`, bodyText: text },
  });
  await prisma.boardMessage.update({ where: { id: parent.id }, data: { replyCount: 1 } });
  await prisma.boardTopic.update({
    where: { id: topicId },
    data: { replyCount: { increment: 1 } },
  });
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
export const deleteBoardUsers = async (
  prisma: PrismaClient,
  users: Array<StampedUser | undefined>
): Promise<void> => {
  const ids = users.map((user) => user?.id).filter((id): id is string => id !== undefined);
  if (ids.length === 0) {
    return;
  }
  // Deleting a topic through Prisma takes its messages and their votes with it.
  await prisma.boardTopic.deleteMany({ where: { creatorId: { in: ids } } });
  await prisma.boardMessage.deleteMany({ where: { authorId: { in: ids } } });
  await prisma.boardMember.deleteMany({ where: { userId: { in: ids } } });
  await prisma.session.deleteMany({ where: { userId: { in: ids } } });
  await prisma.user.deleteMany({ where: { id: { in: ids } } });
};
