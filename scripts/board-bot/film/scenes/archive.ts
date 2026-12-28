/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { startTopic } from '../../browser/topic-form';
import { agree, messageRows } from './moves';
import { posted } from './props';

import type { Scene } from '../stage';

/** What happens to a topic or a message that is taken off the board. */

const TOPIC = {
  title: 'Is this thing on?',
  description: 'Testing, testing. One, two.',
  category: 'GENERAL',
  tags: ['community'],
} as const;

export const archivedAndRestored = (moderator: string, author: string): Scene => ({
  as: moderator,
  ready: async ({ desk, database }) => {
    const page = await desk.open(author, '/community');
    try {
      await startTopic(page, { ...TOPIC, tags: [...TOPIC.tags] });
    } finally {
      await page.context().close();
    }
    const topics = await database.find('boardTopic', { title: TOPIC.title });
    return `/community?topic=${topics.at(-1)?.id ?? ''}`;
  },
  play: async (stage) => {
    const { page, hand, tell } = stage;
    await page.getByRole('heading', { level: 2, name: TOPIC.title }).waitFor();
    await tell('A test topic nobody needs. A moderator deletes it…');
    await hand.press(page.getByRole('button', { name: 'Delete this topic' }));
    await agree(stage, 'Delete');
    await tell('…but nothing is lost: it went to the archive.');
    await hand.press(page.getByRole('link', { name: 'Archive', exact: true }));
    const restore = page.getByRole('button', { name: `Restore the topic ${TOPIC.title}` }).first();
    await restore.waitFor();
    await hand.rest(900);
    await tell('There it is. One press brings it back.');
    await hand.press(restore);
    await page.getByText('Restored to the board.').first().waitFor();
    await tell('Restored, with everything that was in it.');
    const trail = page.getByRole('navigation', { name: 'breadcrumb' });
    await hand.press(trail.getByRole('link', { name: 'Community' }));
    await hand.rest(1800);
  },
});

export const deletedForGood = (admin: string, author: string): Scene => ({
  as: admin,
  ready: (props) =>
    posted(props, author, [
      { kind: 'text', text: 'Posted this in the wrong place, sorry. Can somebody delete it?' },
    ]),
  play: async (stage) => {
    const { page, hand, tell } = stage;
    const row = messageRows(page).filter({ hasText: 'in the wrong place' }).last();
    await row.waitFor();
    await tell('An admin can also delete something for good.');
    await hand.press(row.getByRole('button', { name: /^Delete the message by/ }).first());
    await page.getByRole('alertdialog').waitFor();
    await tell('Without “Soft delete”, it skips the archive.');
    await hand.press(page.getByRole('checkbox', { name: 'Soft delete' }));
    await agree(stage, 'Delete for good');
    await page.getByText('Deleted for good.').first().waitFor();
    await tell('That one is not coming back.');
    await hand.rest(900);
  },
});
