/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { botsWith } from '../plan/cast';

import type { Desk } from './desk';
import type { Page } from '@playwright/test';

const ATTACHING = '/community?view=attaching';

const makeModerators = async (page: Page, usernames: readonly string[]): Promise<void> => {
  await page.getByRole('link', { name: 'Moderators and removed members' }).click();
  await page.locator('[data-hydrated="true"]').filter({ hasText: 'Moderators' }).waitFor();
  const list = page.getByRole('list', { name: 'Moderators' });
  for (const username of usernames) {
    if (await list.getByText(username, { exact: true }).isVisible()) continue;
    await page.getByLabel('Username').fill(username);
    await page.getByRole('button', { name: 'Make moderator' }).click();
    await list.getByText(username, { exact: true }).waitFor();
  }
};

const makeSuperUsers = async (page: Page, usernames: readonly string[]): Promise<void> => {
  await page.getByRole('button', { name: 'Let attach' }).waitFor();
  const list = page.getByRole('list', { name: 'Members who can attach' });
  for (const username of usernames) {
    const standing = list.getByRole('switch', { name: `Make ${username} a super user` });
    // The list may be on its way still; naming a member again who is on it changes nothing.
    if (!(await standing.isVisible())) {
      await page.getByRole('textbox', { name: 'Username' }).fill(username);
      await page.getByRole('button', { name: 'Let attach' }).click();
      await standing.waitFor();
    }
    if (await standing.isChecked()) continue;
    await standing.click();
    await list
      .getByRole('listitem')
      .filter({ hasText: username })
      .filter({ hasText: 'Super user: nothing they upload waits' })
      .waitFor();
  }
};

/** Has the admin give the moderators and the super users their roles, on the board's own pages. */
export const appointCrew = async (desk: Desk): Promise<void> => {
  const admin = botsWith('admin').at(0)?.username ?? '';
  const names = (role: 'moderator' | 'super'): string[] =>
    botsWith(role).map(({ username }) => username);

  const board = await desk.open(admin, '/community');
  await makeModerators(board, names('moderator'));
  await board.context().close();

  const attaching = await desk.open(admin, ATTACHING);
  await makeSuperUsers(attaching, names('super'));
  await attaching.context().close();
};
