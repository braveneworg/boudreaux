/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { toRow } from '@fakefour/data-models';

import { canSeeBoardMessage } from '@/lib/board/board-see-message';
import { dataModel } from '@/lib/mongoose';
import { deleteRows, insertRow } from '@/test-utils/contract-db/contract-database';

import { boardMessageFilter, boardMessagesVisibleTo } from './board-message-filter';

// Contract: a message with any one of the archive's stamps leaves the public
// list and the queue on a real MongoDB, only one archived by itself is left
// to its author, and `canSeeBoardMessage` says the same of each. Runs only
// under `pnpm run test:db`.

const prefix = `__contract:${randomUUID()}:`;
const AT = new Date('2026-12-26T00:00:00.000Z');
const STAMPS = ['archivedAt', 'threadArchivedAt', 'topicArchivedAt'] as const;
const STATUSES = ['HELD', 'APPROVED', 'REMOVED'] as const;

const ids = { ann: '', mod: '', topic: '' };

const newUser = (name: string): Promise<string> =>
  insertRow('user', { email: `${prefix}${name}@example.com`, username: `${prefix}${name}` });

const namesIn = async (filter: object): Promise<string[]> => {
  const stored = await dataModel('boardMessage')
    .find({ $and: [{ topicId: ids.topic }, filter] })
    .lean();
  return stored.map(({ bodyText }) => bodyText).sort();
};

beforeAll(async () => {
  ids.ann = await newUser('ann');
  ids.mod = await newUser('mod');
  ids.topic = await insertRow('boardTopic', {
    creatorId: ids.ann,
    title: `${prefix}archive`,
    description: '',
    accent: 'yellow',
  });
  for (const status of STATUSES) {
    for (const stamp of STAMPS) {
      await insertRow('boardMessage', {
        topicId: ids.topic,
        authorId: ids.ann,
        bodyHtml: '<p>contract</p>',
        bodyText: `${status}:${stamp}`,
        status,
        [stamp]: AT,
      });
    }
  }
});

afterAll(async () => {
  await deleteRows('boardMessage', { topicId: ids.topic });
  await deleteRows('boardTopic', { id: ids.topic });
  await deleteRows('user', { id: [ids.ann, ids.mod] });
});

describe('the board’s message filters on what is archived (Docker Mongo contract)', () => {
  it.each([
    ['public', boardMessageFilter.public],
    ['listed', boardMessageFilter.listed],
    ['held', boardMessageFilter.held],
  ])('%s leaves out every stamp', async (_name, filter) => {
    await expect(namesIn(filter)).resolves.toEqual([]);
  });

  it('shows a member their own message archived by itself, whatever its status', async () => {
    const own = await namesIn(boardMessagesVisibleTo({ id: ids.ann, isModerator: false }));

    expect(own).toEqual(['APPROVED:archivedAt', 'HELD:archivedAt', 'REMOVED:archivedAt']);
  });

  it('shows a moderator nothing archived', async () => {
    await expect(
      namesIn(boardMessagesVisibleTo({ id: ids.mod, isModerator: true }))
    ).resolves.toEqual([]);
  });

  it('canSeeBoardMessage agrees for every reader and stamp', async () => {
    const readers = [
      null,
      { id: ids.ann, isModerator: false },
      { id: ids.ann, isModerator: true },
      { id: ids.mod, isModerator: true },
    ];
    const stored = await dataModel('boardMessage').find({ topicId: ids.topic }).lean();
    const rows = stored.map((message) => toRow('boardMessage', message));

    const byRule = readers.map((viewer) =>
      rows
        .filter((row) => canSeeBoardMessage(row, viewer))
        .map(({ bodyText }) => bodyText)
        .sort()
    );

    expect(byRule).toEqual(
      await Promise.all(readers.map((viewer) => namesIn(boardMessagesVisibleTo(viewer))))
    );
  });
});
