/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { PrismaClient } from '@prisma/client';

import { expect, test } from '../fixtures/base.fixture';
import {
  BOARD_E2E_DATABASE_URL,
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
import { createStampedUser } from '../helpers/stamped-user';

import type { StampedUser } from '../helpers/stamped-user';
import type { Page } from '@playwright/test';

/**
 * Video and audio on the board (ADR-0034), end to end: the upload goes to
 * the local sink, the re-encode is the local adapter's, and a copy is
 * "served" from its CDN address, which the suite answers locally. So this
 * asserts where a player points and who is answered, never that it plays.
 * A message that is not public points at a board address; a public one at
 * its published file.
 *
 * Every user is a stamped user of this run: a draft, an accepted upload
 * agreement and a leave to attach are state no other spec may see on a
 * seeded user.
 */

const prisma = new PrismaClient({ datasourceUrl: BOARD_E2E_DATABASE_URL });

const STAMP = randomUUID().slice(0, 8);
const TOPIC_TITLE = `E2E tape trades ${STAMP}`;
const OPENING_LINE = `Trading dubs, run ${STAMP}.`;
const AUDIO_LINE = `Rough mix of the B-side, run ${STAMP}.`;
const VIDEO_LINE = `Soundcheck from last night, run ${STAMP}.`;

const SONG = { name: 'demo.mp3', mimeType: 'audio/mpeg', buffer: Buffer.from('e2e audio') };
const CLIP = { name: 'clip.mp4', mimeType: 'video/mp4', buffer: Buffer.from('e2e video') };

// The board address a message that is not public plays from.
const BOARD_ADDRESS = /^\/api\/board\/attachments\/[a-f0-9]{24}\/file\?part=copy$/;
// Where an MP3 on the CDN is served from under E2E: a local file (`buildCdnUrl`).
const PUBLISHED_AUDIO = '/e2e/audio/e2e-track-320.mp3';
// A published file's address: its author, its attachment, then the file.
const PUBLISHED_POSTER = /media\/submissions\/[a-f0-9]{24}\/[a-f0-9]{24}\/poster\.jpg$/;

const HELD_NOTE = 'A moderator will look at the message before anyone else can see it.';

let starter: StampedUser | undefined;
let member: StampedUser | undefined;
let moderator: StampedUser | undefined;
let topicId = '';

/**
 * Pick a file in the composer and accept the upload agreement for it. The
 * button takes no file until the page has read the member's draft, and by
 * then the page answers: a file set before that is lost without a trace.
 */
const attach = async (page: Page, file: typeof SONG): Promise<void> => {
  await expect(page.getByRole('button', { name: 'Attach video or audio' })).toBeEnabled();
  await page.getByLabel('File to attach').setInputFiles(file);

  await expect(page.getByRole('alertdialog', { name: 'Before you attach a file' })).toBeVisible();
  await confirmBoardQuestion(page, 'Agree and attach');
};

const send = async (page: Page, text: string): Promise<void> => {
  await writeInBoardEditor(
    page,
    page.getByRole('textbox', { name: `Message ${TOPIC_TITLE}` }),
    text
  );
  await page.getByRole('button', { name: 'Send', exact: true }).click();
};

test.beforeAll(async () => {
  starter = await createStampedUser(prisma, {
    handle: `e2efilestart${STAMP}`,
    name: 'E2E Starter',
  });
  member = await createStampedUser(prisma, { handle: `e2efilefan${STAMP}`, name: 'E2E Fan' });
  moderator = await createStampedUser(prisma, { handle: `e2efilemod${STAMP}`, name: 'E2E Mod' });
  await prisma.boardMember.create({ data: { userId: moderator.id, role: 'MODERATOR' } });
  // As a moderator's "Let attach" leaves a member: what they attach is held.
  await prisma.boardMember.create({
    data: { userId: member.id, attachAllowedAt: new Date(), attachAllowedBy: moderator.id },
  });
  topicId = await seedBoardTopic(prisma, {
    creatorId: starter.id,
    title: TOPIC_TITLE,
    messages: [{ authorId: starter.id, text: OPENING_LINE }],
  });
});

test.afterAll(async () => {
  // Deleting a user through Prisma takes their attachments with it.
  await deleteBoardUsers(prisma, [starter, member, moderator]);
  await prisma.$disconnect();
});

test('a member’s audio waits for a moderator, and plays for everyone once approved', async ({
  browser,
  page,
}) => {
  test.setTimeout(120_000);
  const name = member?.username ?? '';
  const memberPage = await openBoardPageAs(browser, member);
  const moderatorPage = await openBoardPageAs(browser, moderator);
  let boardAddress = '';

  await test.step('the member attaches audio, which is processed into a draft', async () => {
    await gotoBoard(memberPage, boardTopicPath(topicId));
    await attach(memberPage, SONG);

    await expect(
      memberPage.getByText(`demo.mp3 will be posted with your next message. ${HELD_NOTE}`)
    ).toBeVisible({ timeout: 30_000 });
  });

  await test.step('posted with a message, it is held, and plays from a board address', async () => {
    await send(memberPage, AUDIO_LINE);

    const held = boardMessageRow(memberPage, AUDIO_LINE);
    await expect(held.getByText('Awaiting approval')).toBeVisible();
    await expect(
      held.getByText(
        'Has an attachment. Only you and moderators can see this until a moderator approves it.'
      )
    ).toBeVisible();
    const player = held.getByLabel(`Audio from ${name}`);
    await expect(player).toHaveAttribute('src', BOARD_ADDRESS);
    boardAddress = (await player.getAttribute('src')) ?? '';

    // The draft went with the message: the composer offers a file again.
    await expect(memberPage.getByRole('button', { name: 'Attach video or audio' })).toBeEnabled();
  });

  await test.step('its author is sent on to the file; nobody else is told it exists', async () => {
    const asAuthor = await memberPage.request.get(boardAddress, { maxRedirects: 0 });
    const asGuest = await page.request.get(boardAddress, { maxRedirects: 0 });

    expect([asAuthor.status(), asGuest.status()]).toEqual([302, 404]);
    expect(asAuthor.headers()['cache-control']).toBe('private, no-store');

    await gotoBoard(page, boardTopicPath(topicId));
    await expect(boardMessages(page).getByText(OPENING_LINE)).toBeVisible();
    await expect(boardMessages(page).getByText(AUDIO_LINE)).toBeHidden();
  });

  await test.step('a moderator hears it where it waits, and approves it', async () => {
    await gotoBoard(moderatorPage, boardTopicPath(topicId));
    const held = boardMessageRow(moderatorPage, AUDIO_LINE);

    await expect(held.getByLabel(`Audio from ${name}`)).toHaveAttribute('src', BOARD_ADDRESS);
    await held.getByRole('button', { name: 'Approve' }).click();
    await confirmBoardQuestion(moderatorPage, 'Approve');

    await expect(held.getByText('Awaiting approval')).toBeHidden();
  });

  await test.step('it is public, and plays from the CDN', async () => {
    await gotoBoard(page, boardTopicPath(topicId));

    await expect(
      boardMessageRow(page, AUDIO_LINE).getByLabel(`Audio from ${name}`)
    ).toHaveAttribute('src', PUBLISHED_AUDIO);
    // The stored row, not only what the page rendered.
    const stored = await prisma.boardAttachment.findFirst({
      where: { authorId: member?.id ?? '' },
      select: { kind: true, reencodeStatus: true, messageId: true, reencodeJobToken: true },
    });
    expect(stored).toMatchObject({ kind: 'AUDIO', reencodeStatus: 'succeeded' });
    expect(stored?.messageId).toMatch(/^[a-f0-9]{24}$/);
    // The single-use token was claimed by the callback.
    expect(stored?.reencodeJobToken).toBeNull();
  });

  await memberPage.context().close();
  await moderatorPage.context().close();
});

test('a moderator’s video is public the moment it is posted', async ({ browser, page }) => {
  test.setTimeout(120_000);
  const name = moderator?.username ?? '';
  const moderatorPage = await openBoardPageAs(browser, moderator);

  await test.step('the moderator attaches a video, with no word of approval', async () => {
    await gotoBoard(moderatorPage, boardTopicPath(topicId));
    await attach(moderatorPage, CLIP);

    await expect(
      moderatorPage.getByText('clip.mp4 will be posted with your next message.')
    ).toBeVisible({ timeout: 30_000 });
    await expect(moderatorPage.getByText(HELD_NOTE)).toBeHidden();
  });

  await test.step('posted with a message, it is public at once', async () => {
    await send(moderatorPage, VIDEO_LINE);

    const posted = boardMessageRow(moderatorPage, VIDEO_LINE);
    await expect(posted.getByRole('button', { name: `Play Video from ${name}` })).toBeVisible();
    await expect(posted.getByText('Awaiting approval')).toBeHidden();
  });

  await test.step('a guest sees the video behind its poster, on the CDN', async () => {
    await gotoBoard(page, boardTopicPath(topicId));
    const posted = boardMessageRow(page, VIDEO_LINE);

    await expect(posted.getByRole('button', { name: `Play Video from ${name}` })).toBeVisible();
    await expect(posted.getByRole('img', { name: `Video from ${name}` })).toHaveAttribute(
      'src',
      PUBLISHED_POSTER
    );
  });

  await moderatorPage.context().close();
});
