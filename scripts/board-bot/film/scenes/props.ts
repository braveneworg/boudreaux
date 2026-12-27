/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { topicPage } from '../../browser/topic-page';
import { ALL_BOTS } from '../../run/accounts';

import type { Body } from '../../plan/body';
import type { Props } from '../stage';

/** The topic a staff scene is set in: the first the bots started. */
const stageTopic = async ({ database }: Props): Promise<{ path: string; title: string }> => {
  const bots = await database.find('user', ALL_BOTS);
  const topic = await database.findOne('boardTopic', {
    creatorId: { $in: bots.map(({ id }) => id) },
  });
  if (!topic) throw new Error('There is no topic to film in');
  return { path: `/community?topic=${topic.id}`, title: topic.title };
};

/** Has a bot post there, unfilmed, and answers where. */
export const posted = async (props: Props, username: string, body: Body): Promise<string> => {
  const { path, title } = await stageTopic(props);
  const page = await props.desk.open(username, path);
  try {
    await topicPage(page, title).post(body);
  } finally {
    await page.context().close();
  }
  return path;
};

/** Takes away what a clip filmed before gave a member. */
export const plainMember = async ({ database }: Props, username: string): Promise<void> => {
  const { id } = await database.get('user', { username });
  await database.remove('boardMember', { userId: id });
};
