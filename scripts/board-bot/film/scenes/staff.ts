/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { addPicture, agree, messageField, messageRows, openTopic, post } from './moves';
import { plainMember, posted } from './props';

import type { Body } from '../../plan/body';
import type { Scene, Stage } from '../stage';

/** What moderators, super users and the admin do. */

const QUEUE = /^Awaiting approval, \d+ messages?$/;

const withLink = (words: string, url: string): Body => [
  { kind: 'text', text: `${words} ` },
  { kind: 'link', url },
];

export const linkWaits = (username: string): Scene => ({
  as: username,
  play: async (stage) => {
    await openTopic(stage, 0);
    await stage.tell('Links are welcome, but each one waits its turn.');
    await post(stage, 'Every release is here: https://fakefourrecords.com/releases ');
    await stage.tell('Only you and the moderators can see it for now.');
    await stage.hand.point(messageRows(stage.page).last().getByText('Awaiting approval'));
    await stage.hand.rest(1400);
    await stage.tell('Once a moderator approves it, everybody can.');
  },
});

const openQueue = async ({ page, hand, tell }: Stage): Promise<void> => {
  await tell('Moderators have one more page: what awaits approval.');
  await hand.press(page.getByRole('link', { name: QUEUE }));
  await page.getByRole('heading', { level: 2, name: 'Awaiting approval' }).waitFor();
  await hand.rest(900);
};

export const approves = (username: string, author: string): Scene => ({
  as: username,
  ready: async (props) => {
    const url = 'https://fakefourrecords.com/videos';
    await posted(props, author, withLink('All the videos in one place:', url));
  },
  play: async (stage) => {
    const { page, hand, tell } = stage;
    await openQueue(stage);
    await tell('A link to the label’s own videos. That is fine.');
    const held = page.getByRole('article').filter({ hasText: author });
    await hand.press(held.getByRole('button', { name: 'Approve' }));
    await agree(stage, 'Approve');
    await tell('Approved, and out for everyone to see.');
    await hand.rest(900);
  },
});

export const removes = (username: string, author: string): Scene => ({
  as: username,
  ready: async (props) => {
    const url = 'https://example.com/offer/99';
    await posted(props, author, withLink('Cheap followers, best price, act now!!', url));
  },
  play: async (stage) => {
    const { page, hand, tell } = stage;
    await openQueue(stage);
    await tell('Somebody selling followers. No, thank you.');
    const held = page.getByRole('article').filter({ hasText: author });
    await hand.press(held.getByRole('button', { name: 'Remove', exact: true }));
    await agree(stage, 'Remove');
    await tell('Gone, and nobody else ever saw it.');
    await hand.rest(900);
  },
});

export const superUserMade = (admin: string, member: string): Scene => ({
  as: admin,
  ready: (props) => plainMember(props, member),
  play: async ({ page, hand, tell }) => {
    await tell('Some members can attach video and audio.');
    await hand.press(page.getByRole('link', { name: 'Who can attach' }));
    await page.getByRole('heading', { level: 2, name: 'Who can attach' }).waitFor();
    await hand.press(page.getByRole('textbox', { name: 'Username' }));
    await hand.write(member);
    await hand.press(page.getByRole('button', { name: 'Let attach' }));
    const row = page.getByRole('listitem').filter({ hasText: member });
    await row.first().waitFor();
    await tell('What they upload still waits for a moderator.');
    await hand.press(page.getByRole('switch', { name: `Make ${member} a super user` }));
    await row.filter({ hasText: 'Super user: nothing they upload waits' }).first().waitFor();
    await tell('Now it does not: they are a super user.');
    await hand.rest(900);
  },
});

export const superUserPosts = (username: string): Scene => ({
  as: username,
  play: async (stage) => {
    const { page, hand, tell } = stage;
    await openTopic(stage, 0);
    await tell('What a super user uploads does not wait.');
    await hand.press(messageField(page));
    await hand.write('Tonight’s poster, hot off the press.');
    await addPicture(stage);
    await hand.press(page.getByRole('button', { name: 'Send', exact: true }));
    await messageField(page).filter({ hasNotText: /\S/ }).waitFor();
    await tell('Up at once, picture and all.');
    await hand.rest(1200);
  },
});

const openStaffList = async ({ page, hand }: Stage): Promise<void> => {
  await hand.press(page.getByRole('link', { name: 'Moderators and removed members' }));
  await page.locator('[data-hydrated="true"]').filter({ hasText: 'Moderators' }).waitFor();
  await hand.rest(700);
};

export const appoints = (admin: string, member: string): Scene => ({
  as: admin,
  ready: (props) => plainMember(props, member),
  play: async (stage) => {
    const { page, hand, tell } = stage;
    await tell('An admin chooses who looks after the board.');
    await openStaffList(stage);
    await hand.press(page.getByLabel('Username'));
    await hand.write(member);
    await hand.press(page.getByRole('button', { name: 'Make moderator' }));
    const name = page.getByRole('list', { name: 'Moderators' }).getByText(member, { exact: true });
    await name.waitFor();
    await hand.point(name);
    await tell(`${member} is a moderator now.`);
    await tell('The role can be taken back just as easily.');
    await hand.press(page.getByRole('button', { name: `Remove ${member} as a moderator` }));
    await agree(stage, 'Remove moderator');
    await name.waitFor({ state: 'hidden' });
    await hand.rest(1200);
  },
});

export const reports = (username: string, reported: string): Scene => ({
  as: username,
  play: async (stage) => {
    const { page, hand, tell } = stage;
    await tell('Is somebody spoiling it for others? Report them.');
    await hand.press(page.getByRole('button', { name: 'Report abuse' }));
    const dialog = page.getByRole('dialog', { name: 'Report abuse' });
    await hand.press(dialog.getByLabel('Username'));
    await hand.write(reported);
    await hand.press(dialog.getByRole('button', { name: 'Send report' }));
    await agree(stage, 'Send report');
    await tell('The label’s admins are told, and nobody learns who did it.');
    await hand.rest(900);
  },
});

export const memberRemoved = (admin: string, member: string): Scene => ({
  as: admin,
  ready: (props) =>
    posted(props, member, [{ kind: 'text', text: 'First!! First!! First!! Nobody beats me!!' }]),
  play: async (stage) => {
    const { page, hand, tell } = stage;
    await messageRows(page).last().waitFor();
    await tell('Somebody who will not stop can be removed.');
    const kick = page.getByRole('button', { name: `Kick ${member} from the board` }).last();
    await hand.press(kick);
    await agree(stage, 'Remove from the board');
    await tell('Their messages are hidden. They can read, not write.');
    await tell('Lesson learned? An admin can let them back.');
    await openStaffList(stage);
    await hand.press(page.getByRole('button', { name: `Let ${member} back on the board` }));
    await page.getByText(`${member} is back on the board.`).first().waitFor();
    await tell('And everything they wrote is back too.');
    await hand.rest(900);
  },
});
