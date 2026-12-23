/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { expect, test } from '../fixtures/base.fixture';
import {
  boardMessageRow,
  boardTopicPath,
  deleteBoardUsers,
  gotoBoard,
  openBoardPageAs,
  seedBoardReply,
  seedBoardTopic,
} from '../helpers/board';
import { createStampedUser } from '../helpers/stamped-user';

import type { StampedUser } from '../helpers/stamped-user';

const STAMP = randomUUID().slice(0, 8);
const MESSAGE = `Who has the tape, run ${STAMP}?`;
const REPLY = `It is in the van, run ${STAMP}.`;

/** The space a thread leaves between its parts, in pixels. */
const THREAD_GAP = 12;

let member: StampedUser | undefined;
let topicId = '';

test.beforeAll(async () => {
  member = await createStampedUser({ handle: `e2espace${STAMP}`, name: 'E2E Member' });
  const authorId = member.id;
  topicId = await seedBoardTopic({
    creatorId: authorId,
    title: `E2E thread spacing ${STAMP}`,
    messages: [{ authorId, text: MESSAGE }],
  });
  await seedBoardReply({ topicId, parentText: MESSAGE, authorId, text: REPLY });
});

test.afterAll(async () => {
  await deleteBoardUsers([member]);
});

test('the reply field stands clear of the votes on the reply above it', async ({ browser }) => {
  const page = await openBoardPageAs(browser, member);
  await gotoBoard(page, boardTopicPath(topicId));
  const row = boardMessageRow(page, MESSAGE);
  await row.getByRole('button', { name: '1 reply' }).click();
  const thread = row.getByRole('group', { name: /^Replies to @/ });
  await expect(thread.getByRole('button', { name: /^Thumbs down/ })).toBeVisible();
  await expect(thread.getByRole('textbox', { name: /^Reply to @/ })).toBeVisible();

  // Both boxes are read in one frame: the thread may still be sliding open.
  const gap = await thread.evaluate((element) => {
    const votes = element.querySelector('button[aria-label^="Thumbs down"]');
    const field = element.lastElementChild;
    if (votes === null || field === null) {
      throw new Error('The thread shows no votes, or no reply field');
    }

    return field.getBoundingClientRect().top - votes.getBoundingClientRect().bottom;
  });

  expect(gap).toBeCloseTo(THREAD_GAP, 0);
  await page.context().close();
});
