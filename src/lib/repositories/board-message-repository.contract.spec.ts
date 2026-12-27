/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import type { CreateBoardMessageData } from '@/lib/types/domain/board-records';
import { countRows, deleteRows } from '@/test-utils/contract-db/contract-database';
import { sampleSeeder } from '@/test-utils/contract-db/sample-rows';

import { BoardMessageRepository } from './board-message-repository';
import { BoardModerationRepository } from './board-moderation-repository';

// Contract: a stored message, and the reads of messages other than a topic's
// pages, on a real MongoDB. Pages and grouped counts are in
// `board-reads.contract.spec.ts`, the counts kept on a row in
// `board-writes.contract.spec.ts`. Runs only under `pnpm run test:db`.

const prefix = `__contract:${randomUUID()}:`;
const { seed, removeSeeded } = sampleSeeder(prefix);
const ABSENT = '0'.repeat(24);
const LONG_AGO = new Date('1990-01-01T00:00:00.000Z');
const AT = new Date('2026-01-01T00:00:00.000Z');
const LATER = new Date('2026-02-01T00:00:00.000Z');

const users = { ann: '', bob: '', poster: '' };
const ids = {
  parent: '',
  public: '',
  later: '',
  held: '',
  olderHeld: '',
  removed: '',
  toDecide: '',
};
let topicId = '';
let quietTopicId = '';

const messageIn = (over: Partial<CreateBoardMessageData> = {}): CreateBoardMessageData => ({
  topicId: quietTopicId,
  authorId: users.poster,
  parentId: null,
  bodyHtml: '<p>hello</p>',
  bodyText: 'hello',
  hasLink: true,
  status: 'APPROVED',
  ...over,
});

const idsOf = (rows: Array<{ id: string }>): string[] => rows.map(({ id }) => id);

const notFound = { name: 'DataError', code: 'NOT_FOUND' };

beforeAll(async () => {
  users.ann = await seed('user', { username: `${prefix}ann`, email: `${prefix}ann@example.com` });
  users.bob = await seed('user', { username: null });
  users.poster = await seed('user');
  topicId = await seed('boardTopic', { creatorId: users.ann, title: `${prefix}Topic` });
  quietTopicId = await seed('boardTopic', { creatorId: users.ann });
  const message = { topicId, decidedBy: undefined, updatedAt: AT };
  ids.parent = await seed('boardMessage', {
    ...message,
    authorId: users.ann,
    parentId: undefined,
    createdAt: AT,
  });
  const reply = { ...message, parentId: ids.parent };
  ids.later = await seed('boardMessage', { ...reply, authorId: users.ann, createdAt: LATER });
  ids.public = await seed('boardMessage', { ...reply, authorId: users.bob, createdAt: AT });
  ids.held = await seed('boardMessage', {
    ...reply,
    authorId: users.bob,
    status: 'HELD',
    createdAt: new Date('1990-02-01T00:00:00.000Z'),
  });
  ids.olderHeld = await seed('boardMessage', {
    ...reply,
    authorId: users.ann,
    status: 'HELD',
    createdAt: LONG_AGO,
  });
  ids.removed = await seed('boardMessage', {
    ...reply,
    authorId: users.bob,
    status: 'REMOVED',
    createdAt: AT,
  });
  ids.toDecide = await seed('boardMessage', {
    topicId: quietTopicId,
    authorId: await seed('user'),
    parentId: null,
    status: 'HELD',
    decidedBy: undefined,
    updatedAt: LONG_AGO,
  });
});

afterAll(async () => {
  await deleteRows('boardMessage', { authorId: [users.poster, ABSENT] });
  // A stored message leaves its author the member row it claimed.
  await deleteRows('boardMember', { userId: [users.poster, ABSENT] });
  await removeSeeded();
});

describe('BoardMessageRepository (Docker Mongo contract)', () => {
  it('stores a message, and answers it with its author as the next read does', async () => {
    const data = messageIn({ status: 'HELD' });

    const created = await BoardMessageRepository.create(data);

    expect(created).toEqual({
      id: expect.stringMatching(/^[0-9a-f]{24}$/),
      ...data,
      decidedAt: null,
      decidedBy: null,
      hiddenAt: null,
      archivedAt: null,
      archivedBy: null,
      threadArchivedAt: null,
      topicArchivedAt: null,
      upCount: 0,
      downCount: 0,
      replyCount: 0,
      isDescription: false,
      createdAt: expect.any(Date),
      updatedAt: expect.any(Date),
      author: {
        id: users.poster,
        username: expect.stringContaining(prefix),
        email: expect.stringContaining(prefix),
      },
    });
    expect(await BoardMessageRepository.findById(created.id)).toEqual(created);
  });

  it('stores no public message in a topic that is not stored', async () => {
    await expect(
      BoardMessageRepository.create(messageIn({ topicId: ABSENT }))
    ).rejects.toMatchObject(notFound);
    expect(await countRows('boardMessage', { topicId: ABSENT })).toBe(0);
  });

  it('stores no reply to a message that is not stored', async () => {
    await expect(
      BoardMessageRepository.create(messageIn({ parentId: ABSENT }))
    ).rejects.toMatchObject(notFound);
    expect(await countRows('boardMessage', { parentId: ABSENT })).toBe(0);
  });

  it('stores no message whose author is not stored', async () => {
    await expect(
      BoardMessageRepository.create(messageIn({ authorId: ABSENT }))
    ).rejects.toMatchObject({ name: 'DataError' });
    expect(await countRows('boardMessage', { authorId: ABSENT })).toBe(0);
  });

  it('answers null for a message that is not stored', async () => {
    expect(await BoardMessageRepository.findById(ABSENT)).toBeNull();
  });

  it('lists the replies a reader may see, oldest first, as many as asked', async () => {
    const seenBy = async (viewer: Parameters<typeof BoardMessageRepository.findReplies>[1]) =>
      idsOf(await BoardMessageRepository.findReplies(ids.parent, viewer, 9));

    expect([
      await seenBy(null),
      await seenBy({ id: users.bob, isModerator: false }),
      idsOf(await BoardMessageRepository.findReplies(ids.parent, null, 1)),
      await BoardMessageRepository.findReplies(ids.parent, null, 0),
    ]).toEqual([
      [ids.public, ids.later],
      [ids.held, ids.public, ids.removed, ids.later],
      [ids.public],
      [],
    ]);
  });

  it('counts what a member wrote since a moment, in any state', async () => {
    expect([
      await BoardMessageRepository.countByAuthorSince(users.bob, AT),
      await BoardMessageRepository.countByAuthorSince(users.ann, LATER),
    ]).toEqual([2, 1]);
  });

  it('finds everything public one member wrote, the newest first, with its topic', async () => {
    const { total, rows: found } = await BoardMessageRepository.search({ authorId: users.ann }, 9);

    expect(total).toBe(2);
    expect(idsOf(found)).toEqual([ids.later, ids.parent]);
    expect(found[0]).toMatchObject({
      author: { id: users.ann, username: `${prefix}ann`, email: `${prefix}ann@example.com` },
      topic: { title: `${prefix}Topic` },
    });
    expect(await BoardMessageRepository.search({ authorId: users.ann }, 0)).toEqual({
      total: 2,
      rows: [],
    });
  });

  it('names no participant whose only messages in a topic are held or removed', async () => {
    // Nothing public is ever stored in the quiet topic.
    expect([
      await BoardMessageRepository.findParticipantIds(topicId),
      await BoardMessageRepository.findParticipantIds(quietTopicId),
    ]).toEqual([[users.ann, users.bob], []]);
  });

  it('answers no page of a page of none', async () => {
    expect(await BoardMessageRepository.findPage(topicId, null, 0)).toEqual([]);
  });
});

describe('BoardModerationRepository (Docker Mongo contract)', () => {
  it('lists the held messages, the longest wait first, each with its topic', async () => {
    const held = await BoardModerationRepository.findHeld(2);

    expect(idsOf(held)).toEqual([ids.olderHeld, ids.held]);
    expect(held[1]).toMatchObject({
      author: { id: users.bob, username: null },
      topic: { title: `${prefix}Topic` },
    });
    expect(await BoardModerationRepository.findHeld(0)).toEqual([]);
  });

  it('counts at least the held messages it stored', async () => {
    expect(await BoardModerationRepository.countHeld()).toBeGreaterThanOrEqual(2);
  });

  it('answers a decided message as it stands, and null for one that is not stored', async () => {
    const decision = { status: 'REMOVED', decidedBy: users.bob, decidedAt: AT } as const;

    const decided = await BoardModerationRepository.decide(ids.toDecide, decision);

    expect(decided).toMatchObject({ id: ids.toDecide, ...decision });
    expect((decided?.updatedAt ?? LONG_AGO) > LONG_AGO).toBe(true);
    expect(await BoardMessageRepository.findById(ids.toDecide)).toEqual(decided);
    expect(await BoardModerationRepository.decide(ABSENT, decision)).toBeNull();
  });
});
