/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { addPicture, messageField, openTopic } from './moves';

import type { Scene } from '../stage';

/** What a message can hold, and how one is found again. */

export const topicWithPicture = (username: string): Scene => ({
  as: username,
  play: async (stage) => {
    const { page, hand, tell } = stage;
    const title = 'Draw the band you just saw';
    await tell('A topic can open with a picture.');
    await hand.press(page.getByRole('button', { name: 'Create', exact: true }));
    const form = page.getByRole('dialog', { name: 'Start a topic' });
    await hand.press(form.getByLabel('Title'));
    await hand.write(title);
    await hand.press(form.getByRole('textbox', { name: /description/i }));
    await hand.write('No talent needed. Here is mine.');
    await tell('Add it where you describe the topic.');
    await addPicture(stage);
    await hand.press(form.getByRole('combobox', { name: 'Category' }));
    await hand.write('Photography');
    await hand.press(page.getByRole('option', { name: 'Photography', exact: true }));
    await hand.press(form.getByLabel('Tags'));
    await hand.write('artwork, live');
    await hand.press(form.getByRole('button', { name: 'Create topic' }));
    await form.waitFor({ state: 'hidden' });
    await page.getByRole('heading', { level: 2, name: title }).waitFor();
    await tell('And it is the first thing everyone sees.');
    await hand.rest(900);
  },
});

export const formatting = (username: string): Scene => ({
  as: username,
  play: async (stage) => {
    const { page, hand, tell } = stage;
    await openTopic(stage, 2);
    await hand.press(messageField(page));
    await hand.write('That drum break is ');
    await tell('B is for bold…');
    await hand.press(page.getByRole('button', { name: 'Bold', exact: true }));
    await hand.write('enormous');
    await hand.press(page.getByRole('button', { name: 'Bold', exact: true }));
    await hand.write(', and the outro is ');
    await tell('…and I for italics.');
    await hand.press(page.getByRole('button', { name: 'Italic', exact: true }));
    await hand.write('even better');
    await hand.press(page.getByRole('button', { name: 'Italic', exact: true }));
    await hand.write('. Thank you ');
    await tell('Press @ to name somebody in the topic.');
    await hand.press(page.getByRole('button', { name: 'Mention someone' }));
    await hand.press(page.getByRole('menuitem').first());
    await hand.write('for the tip.');
    await hand.press(page.getByRole('button', { name: 'Send', exact: true }));
    await messageField(page).filter({ hasNotText: /\S/ }).waitFor();
    await tell('Sent, just as it looked.');
    await hand.rest(900);
  },
});

export const emoji = (username: string): Scene => ({
  as: username,
  play: async (stage) => {
    const { page, hand, tell } = stage;
    await openTopic(stage, 0);
    await hand.press(messageField(page));
    await hand.write('Listening to this one all week ');
    await tell('For the right emoji, press the smile.');
    await hand.press(page.getByRole('button', { name: 'Emoji', exact: true }));
    const search = page.getByRole('dialog').getByRole('searchbox');
    await search.waitFor();
    await hand.rest(1200);
    await tell('Type what you are looking for.');
    await hand.press(search);
    await hand.write('headphone');
    await hand.rest(900);
    await hand.press(page.getByRole('gridcell').first());
    await hand.rest(600);
    await hand.press(page.getByRole('button', { name: 'Send', exact: true }));
    await messageField(page).filter({ hasNotText: /\S/ }).waitFor();
    await tell('Perfect.');
    await hand.rest(900);
  },
});

export const searchOnDesktop = (username: string): Scene => ({
  as: username,
  play: async ({ page, hand, tell }) => {
    await tell('Looking for something somebody said? Search it.');
    const field = page.getByRole('searchbox', { name: 'Search messages' });
    await hand.press(field);
    await hand.write('cassette');
    await hand.rest(900);
    await hand.press(page.getByRole('button', { name: 'Search', exact: true }));
    const found = page.getByRole('list', { name: 'Search results' });
    await found.waitFor();
    await tell('Every message with the word, from every topic.');
    await hand.scroll(found, 420);
    await hand.rest(700);
    await tell('Or find everything one member wrote.');
    await hand.press(field);
    await field.selectText();
    await hand.write('@side-b-bot');
    await hand.press(page.getByRole('button', { name: 'Search', exact: true }));
    await found.waitFor();
    await hand.rest(2200);
  },
});

export const searchOnPhone = (username: string): Scene => ({
  as: username,
  play: async (stage) => {
    const { page, hand, tell } = stage;
    await openTopic(stage, 0);
    await tell('The magnifier searches every message.');
    await hand.press(page.getByRole('button', { name: 'Search messages' }));
    const dialog = page.getByRole('dialog', { name: 'Search' });
    await hand.press(dialog.getByRole('searchbox'));
    await hand.write('turntable');
    const found = dialog.getByRole('listitem').getByRole('link').first();
    await found.waitFor();
    await tell('Matches show up while you type.');
    await hand.rest(900);
    await tell('Tap one to go to it.');
    await hand.press(found);
    await dialog.waitFor({ state: 'hidden' });
    await hand.rest(2200);
  },
});

export const pictureOnPhone = (username: string): Scene => ({
  as: username,
  play: async (stage) => {
    const { page, hand, tell } = stage;
    await openTopic(stage, 1);
    await hand.press(messageField(page));
    await hand.write('Drew this on the train home.');
    await tell('Tap the picture button to add one.');
    await addPicture(stage);
    await hand.press(page.getByRole('button', { name: 'Send', exact: true }));
    await messageField(page).filter({ hasNotText: /\S/ }).waitFor();
    await tell('Moderators look at pictures first. Then everyone can.');
    await hand.rest(1200);
  },
});
