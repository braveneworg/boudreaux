/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { toRow, type Row } from '@fakefour/data-models';

import { canSeeBoardMessage } from '@/lib/board/board-see-message';
import { dataModel } from '@/lib/mongoose';
import type { BoardMessageReader } from '@/lib/types/domain/board-records';
import { deleteRows, findRowIds, insertRow } from '@/test-utils/contract-db/contract-database';
import type { RowMatch, SeedRow } from '@/test-utils/contract-db/documents';

import { boardMessageFilter, boardMessagesVisibleTo } from './board-message-filter';

// Contract: the board's message filters match exactly the rows the rule says on a
// real MongoDB, for every state a message can be in and every way its
// `hiddenAt` can be stored, and `canSeeBoardMessage` agrees with
// `boardMessagesVisibleTo` for every kind of reader. Runs only under
// `pnpm run test:db`.

type Status = 'HELD' | 'APPROVED' | 'REMOVED';
type Stored = 'absent' | 'null' | 'set';
type Author = 'ann' | 'bob';

const STATUSES: Status[] = ['HELD', 'APPROVED', 'REMOVED'];
const STORED: Stored[] = ['absent', 'null', 'set'];
const AUTHORS: Author[] = ['ann', 'bob'];

const dateFor = (stored: Stored): Date | null | undefined =>
  stored === 'set' ? new Date('2026-12-01T00:00:00.000Z') : stored === 'null' ? null : undefined;

const prefix = `__contract:${randomUUID()}:`;
const bodyOf = (status: Status, hidden: Stored, author: Author): string =>
  `${prefix}${status}:hidden=${hidden}:by=${author}`;

const userIds = new Map<string, string>();
const idOf = (name: string): string => userIds.get(name) ?? '';

const expectBodies = (
  predicate: (status: Status, hidden: Stored, author: Author) => boolean
): string[] =>
  STATUSES.flatMap((status) =>
    STORED.flatMap((hidden) =>
      AUTHORS.filter((author) => predicate(status, hidden, author)).map((author) =>
        bodyOf(status, hidden, author)
      )
    )
  ).sort();

const messageScope = (): RowMatch<'boardMessage'> => ({ bodyText: { startsWith: prefix } });

const findMessages = async (filter: object): Promise<Row<'boardMessage'>[]> => {
  const ids = await findRowIds('boardMessage', messageScope());
  const stored = await dataModel('boardMessage')
    .find({ _id: { $in: ids }, ...filter })
    .lean();
  return stored.map((message) => toRow('boardMessage', message));
};

const findBodies = async (filter: object): Promise<string[]> =>
  (await findMessages(filter)).map(({ bodyText }) => bodyText).sort();

const isPublic = (status: Status, hidden: Stored): boolean =>
  status === 'APPROVED' && hidden !== 'set';

const seedUsers = async (): Promise<void> => {
  const users: SeedRow<'user'>[] = [
    { email: `${prefix}ann@example.com`, username: `${prefix}ann` },
    { email: `${prefix}bob@example.com`, username: `${prefix}bob` },
    { email: `${prefix}mod@example.com`, username: `${prefix}mod` },
  ];
  for (const data of users) {
    const id = await insertRow('user', data);
    userIds.set((data.username ?? '').slice(prefix.length), id);
  }
};

const seedTopic = (): Promise<string> =>
  insertRow('boardTopic', {
    creatorId: idOf('ann'),
    title: `${prefix}messages`,
    description: '',
    accent: 'yellow',
  });

beforeAll(async () => {
  await seedUsers();
  const topicId = await seedTopic();
  // One message per state, per storage of `hiddenAt`, per author. An omitted
  // field is genuinely absent from the document.
  for (const status of STATUSES) {
    for (const hidden of STORED) {
      for (const author of AUTHORS) {
        await insertRow('boardMessage', {
          topicId,
          authorId: idOf(author),
          bodyHtml: '<p>contract</p>',
          bodyText: bodyOf(status, hidden, author),
          status,
          hiddenAt: dateFor(hidden),
        });
      }
    }
  }
});

afterAll(async () => {
  await deleteRows('boardMessage', messageScope());
  await deleteRows('boardTopic', { title: { startsWith: prefix } });
  await deleteRows('user', { email: { startsWith: prefix } });
});

describe('boardMessageFilter (Docker Mongo contract)', () => {
  it('seeds one message per state, storage and author', async () => {
    expect(await findBodies({})).toEqual(expectBodies(() => true));
  });

  it('public matches an approved message whose hiddenAt is null or absent', async () => {
    expect(await findBodies(boardMessageFilter.public)).toEqual(expectBodies(isPublic));
  });

  it('held matches a held message whose hiddenAt is null or absent', async () => {
    expect(await findBodies(boardMessageFilter.held)).toEqual(
      expectBodies((status, hidden) => status === 'HELD' && hidden !== 'set')
    );
  });
});

describe('boardMessagesVisibleTo (Docker Mongo contract)', () => {
  const readers = (): Array<[string, BoardMessageReader | null]> => [
    ['a guest', null],
    ['a member', { id: idOf('ann'), isModerator: false }],
    ['a moderator with no messages', { id: idOf('mod'), isModerator: true }],
    ['a moderator with messages', { id: idOf('ann'), isModerator: true }],
  ];

  it('shows a guest the public messages alone', async () => {
    expect(await findBodies(boardMessagesVisibleTo(null))).toEqual(expectBodies(isPublic));
  });

  it('shows a member the public messages and their own held and removed ones', async () => {
    expect(
      await findBodies(boardMessagesVisibleTo({ id: idOf('ann'), isModerator: false }))
    ).toEqual(
      expectBodies(
        (status, hidden, author) =>
          isPublic(status, hidden) ||
          (author === 'ann' && hidden !== 'set' && status !== 'APPROVED')
      )
    );
  });

  it('shows a moderator every held message, and no one else’s removed one', async () => {
    expect(
      await findBodies(boardMessagesVisibleTo({ id: idOf('mod'), isModerator: true }))
    ).toEqual(
      expectBodies(
        (status, hidden) => isPublic(status, hidden) || (status === 'HELD' && hidden !== 'set')
      )
    );
  });

  it('canSeeBoardMessage agrees with the filter for every reader and row', async () => {
    const rows = await findMessages({});

    const fromPredicate = readers().map(([, viewer]) =>
      rows
        .filter((row) => canSeeBoardMessage(row, viewer))
        .map(({ bodyText }) => bodyText)
        .sort()
    );
    const fromFilter = await Promise.all(
      readers().map(([, viewer]) => findBodies(boardMessagesVisibleTo(viewer)))
    );

    expect(fromPredicate).toEqual(fromFilter);
  });
});
