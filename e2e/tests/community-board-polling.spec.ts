/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { PrismaClient } from '@prisma/client';

import { expect, test } from '../fixtures/base.fixture';
import {
  BOARD_E2E_DATABASE_URL,
  boardMessages,
  boardTopicPath,
  deleteBoardUsers,
  gotoBoard,
  seedBoardTopic,
} from '../helpers/board';
import { createStampedUser } from '../helpers/stamped-user';

import type { StampedUser } from '../helpers/stamped-user';

/**
 * The board keeps itself current by polling, whatever becomes of its event
 * stream: a reader with a topic open sees what someone else writes there on
 * the topic's next poll, without a reload.
 *
 * The message is stored directly, as a post stores one, so no stream is
 * told of it. The reader's stream is refused as well: every spec shares one
 * server, and a write of another spec's would tell this reader's page to
 * read, which would show the message without a poll.
 * `community-board-stream.spec.ts` proves the stream.
 */

const prisma = new PrismaClient({ datasourceUrl: BOARD_E2E_DATABASE_URL });

const STAMP = randomUUID().slice(0, 8);
const FIRST_LINE = `Doors at seven, run ${STAMP}.`;
const LATER_LINE = `Bring earplugs, run ${STAMP}.`;
// The open topic asks again every ten seconds; twice that is the wait.
const NEXT_READ_MS = 20_000;

let writer: StampedUser | undefined;
let topicId = '';

test.beforeAll(async () => {
  writer = await createStampedUser(prisma, { handle: `e2elive${STAMP}`, name: 'E2E Writer' });
  topicId = await seedBoardTopic(prisma, {
    creatorId: writer.id,
    title: `E2E live ${STAMP}`,
    messages: [{ authorId: writer.id, text: FIRST_LINE }],
  });
});

test.afterAll(async () => {
  await deleteBoardUsers(prisma, [writer]);
  await prisma.$disconnect();
});

test('a message someone else writes appears on the next poll, with no event stream', async ({
  page,
}) => {
  test.setTimeout(60_000);
  await page.route('**/api/board/events', (route) => route.abort());
  await gotoBoard(page, boardTopicPath(topicId));
  await expect(boardMessages(page).getByText(FIRST_LINE)).toBeVisible();
  await expect(boardMessages(page).getByRole('article')).toHaveCount(1);

  await prisma.boardMessage.create({
    data: {
      topicId,
      authorId: writer?.id ?? '',
      bodyHtml: `<p>${LATER_LINE}</p>`,
      bodyText: LATER_LINE,
    },
  });

  await expect(boardMessages(page).getByText(LATER_LINE)).toBeVisible({ timeout: NEXT_READ_MS });
  await expect(boardMessages(page).getByRole('article')).toHaveCount(2);
});
