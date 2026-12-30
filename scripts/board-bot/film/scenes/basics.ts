/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { goTo, waitForBoard } from '../../browser/desk';
import { BOT_ADDRESS_ENDING } from '../../plan/cast';
import { messageRows, openTopic, post, topicStrips } from './moves';

import type { Scene } from '../stage';

/** What every member can do. Each is filmed on a computer and on a phone, by another bot. */

export const signIn = (username: string): Scene => ({
  as: null,
  play: async (stage) => {
    const { page, hand, tell, desk } = stage;
    const invitation = page.locator('footer').getByRole('link', { name: 'Sign in', exact: true });
    // A phone shows the topics first, and this under a topic.
    if (!(await invitation.isVisible())) await openTopic(stage, 0);
    await tell('Anyone can read the board. To write, sign in.');
    await hand.press(invitation);
    await page.locator('input#email').waitFor();
    await tell('No password: only your email address.');
    await hand.press(page.locator('input#email'));
    await hand.write(`${username}${BOT_ADDRESS_ENDING}`);
    await hand.press(page.getByRole('button', { name: 'Email me a sign-in link' }));
    await page.waitForURL(/\/success\//);
    await tell('A link is on its way. Open it from your email…');
    await hand.rest(800);
    await goTo(page, await desk.linkFor(username));
    await waitForBoard(page);
    await tell('…and you are in.');
    await hand.rest(1800);
  },
});

export const browse = (username: string): Scene => ({
  as: username,
  play: async (stage) => {
    const { page, hand, tell } = stage;
    const topics = topicStrips(page).first();
    await tell('Every topic has a category and a few tags.');
    await hand.scroll(topics, 420);
    await hand.scroll(topics, 420);
    await hand.scroll(topics, -840);
    await tell('Sort them by what is trending, new or old.');
    await hand.press(page.getByRole('button', { name: 'Most recent' }));
    await hand.rest(900);
    await hand.press(page.getByRole('button', { name: 'Oldest' }));
    await hand.rest(900);
    await hand.press(page.getByRole('button', { name: 'Trending' }));
    await hand.rest(600);
    await tell('Open one, and read back as far as you like.');
    await openTopic(stage, 1);
    await hand.scroll(messageRows(page).last(), -450);
    await hand.scroll(messageRows(page).last(), -450);
    await hand.rest(800);
  },
});

interface TopicWords {
  title: string;
  description: string;
  category: string;
  tags: string;
}

export const startTopic = (username: string, words: TopicWords): Scene => ({
  as: username,
  play: async ({ page, hand, tell }) => {
    await tell('Something new to talk about? Start a topic.');
    await hand.press(page.getByRole('button', { name: 'Create', exact: true }));
    const form = page.getByRole('dialog', { name: 'Start a topic' });
    await hand.press(form.getByLabel('Title'));
    await hand.write(words.title);
    await hand.press(form.getByRole('textbox', { name: /description/i }));
    await hand.write(words.description);
    await tell('Search the 44 categories for one.');
    await hand.press(form.getByRole('combobox', { name: 'Category' }));
    await hand.write(words.category);
    await hand.rest(700);
    await hand.press(page.getByRole('option', { name: words.category, exact: true }));
    await tell('Up to five tags help others find it.');
    await hand.press(form.getByLabel('Tags'));
    await hand.write(words.tags);
    await hand.press(form.getByRole('button', { name: 'Create topic' }));
    await form.waitFor({ state: 'hidden' });
    await page.getByRole('heading', { level: 2, name: words.title }).waitFor();
    await tell('There it is, ready for the first message.');
  },
});

export const postMessage = (username: string, position: number, words: string): Scene => ({
  as: username,
  play: async (stage) => {
    await stage.tell('Find a topic you have something to say about.');
    await openTopic(stage, position);
    await stage.tell('Write your message at the bottom, and send it.');
    await post(stage, words);
    await stage.tell('It is up at once, for everybody.');
  },
});

export const answer = (username: string, position: number, words: string): Scene => ({
  as: username,
  play: async (stage) => {
    const { page, hand, tell } = stage;
    await openTopic(stage, position);
    await tell('Have an answer? Open the thread under the message.');
    const row = messageRows(page).last();
    await hand.press(row.locator('[data-board-votes] > button[aria-expanded]').first());
    const thread = row.getByRole('group', { name: /^Replies to / });
    const field = thread.getByRole('textbox', { name: /^Reply to / });
    await hand.press(field);
    await hand.write(words);
    await hand.rest(400);
    await hand.press(thread.getByRole('button', { name: 'Reply', exact: true }).last());
    await field.filter({ hasNotText: /\S/ }).waitFor();
    await hand.point(thread.getByText(words).last());
    await tell('Your reply stays with the message it answers.');
    await hand.rest(900);
  },
});

export const vote = (username: string, position: number): Scene => ({
  as: username,
  play: async (stage) => {
    const { page, hand, tell } = stage;
    await openTopic(stage, position);
    await tell('Agree? Give it a thumbs up.');
    const row = messageRows(page).last();
    const up = row.getByRole('button', { name: /^Thumbs up/ }).first();
    const down = row.getByRole('button', { name: /^Thumbs down/ }).first();
    if ((await up.getAttribute('aria-pressed')) === 'true') await hand.press(up);
    await hand.press(up);
    await hand.rest(900);
    await tell('Changed your mind? Press the other one.');
    await hand.press(down);
    await hand.rest(900);
    await tell('Press it again to take your vote back.');
    await hand.press(down);
    await hand.rest(900);
    await hand.press(up);
    await tell('One vote each, on every message.');
  },
});

export const filter = (username: string): Scene => ({
  as: username,
  play: async ({ page, hand, tell }) => {
    await tell('Press a tag to see its topics only.');
    await hand.press(page.getByRole('link', { name: /^#.+, show its topics$/ }).nth(1));
    const picked = page.getByRole('link', { name: /, show every topic again$/ });
    await picked.waitFor();
    await hand.rest(1500);
    await tell('Press × to see every topic again.');
    await hand.press(picked);
    await hand.rest(900);
    await tell('Categories work the same way.');
    await hand.press(page.getByRole('link', { name: /^[^#].+, show its topics$/ }).first());
    await picked.waitFor();
    await hand.rest(1500);
    await hand.press(picked);
    await hand.rest(900);
  },
});
