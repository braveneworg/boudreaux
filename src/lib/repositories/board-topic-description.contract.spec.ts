/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import type { CreateBoardTopicData, NewBoardDescription } from '@/lib/types/domain/board-records';
import { countRows, deleteRows, readRow } from '@/test-utils/contract-db/contract-database';
import { sampleSeeder } from '@/test-utils/contract-db/sample-rows';

import { BoardMessageRepository } from './board-message-repository';
import { BoardModerationRepository } from './board-moderation-repository';
import { BoardTopicRepository } from './board-topic-repository';

// Contract: a topic's description on a real MongoDB (ADR-0039). It is a
// message like any other to a moderator, and is in no list or count of the
// topic's messages. Runs only under `pnpm run test:db`.

const prefix = `__contract:${randomUUID()}:`;
const { seed, removeSeeded } = sampleSeeder(prefix);
const AT = new Date('2026-12-26T12:00:00.000Z');
const LONG_AGO = new Date('2000-01-01T00:00:00.000Z');
/** A word no other row of the database holds. */
const WORD = randomUUID();

const members: string[] = [];

const newMember = async (): Promise<string> => {
  const id = await seed('user');
  members.push(id);
  return id;
};

const topicBy = (creatorId: string): CreateBoardTopicData => ({
  creatorId,
  title: `${prefix}${randomUUID()}`,
  description: '',
  category: 'GENERAL',
  tags: [],
  accent: 'yellow',
});

const saying = (over: Partial<NewBoardDescription> = {}): NewBoardDescription => ({
  bodyHtml: `<p>${WORD}</p>`,
  bodyText: WORD,
  hasLink: false,
  status: 'APPROVED',
  attachmentId: null,
  pictures: [],
  ...over,
});

const replyCountOf = async (topicId: string): Promise<number> =>
  (await readRow('boardTopic', topicId, ['replyCount'])).replyCount;

/** A message of the topic's own, stored before descriptions were messages: it has no such field. */
const olderMessageIn = (topicId: string, authorId: string): Promise<string> =>
  seed('boardMessage', {
    topicId,
    authorId,
    parentId: null,
    decidedBy: null,
    isDescription: undefined,
  });

afterAll(async () => {
  await deleteRows('boardMessage', { authorId: members });
  await deleteRows('boardTopic', { creatorId: members });
  await deleteRows('boardMember', { userId: members });
  await removeSeeded();
});

describe('a topic’s description (Docker Mongo contract)', () => {
  it('is read back as it was stored, with its creator', async () => {
    const ann = await newMember();

    const { topic, ...stored } = await BoardTopicRepository.createWithDescription(
      topicBy(ann),
      saying()
    );

    expect(await BoardTopicRepository.findListedById(topic.id)).toEqual(topic);
    expect(await BoardTopicRepository.findDescription(topic.id, null)).toEqual(stored);
  });

  it('is in no list, count or search of the topic’s messages, and an older message is', async () => {
    const ann = await newMember();
    const bob = await newMember();
    const { topic } = await BoardTopicRepository.createWithDescription(topicBy(ann), saying());
    const older = await olderMessageIn(topic.id, bob);

    const page = await BoardMessageRepository.findPage(topic.id, null, 9);
    const activity = await BoardMessageRepository.countPublicByTopicSince(LONG_AGO);

    expect(page.map(({ id }) => id)).toEqual([older]);
    expect(await BoardMessageRepository.findParticipantIds(topic.id)).toEqual([bob]);
    expect(activity.find(({ topicId }) => topicId === topic.id)?.count).toBe(1);
    expect(
      (await BoardMessageRepository.search({ text: WORD, authorIds: [ann], topicIds: [] }, 9)).total
    ).toBe(0);
  });

  it('waits for a moderator where its creator and the moderators see it, and is counted nowhere once approved', async () => {
    const ann = await newMember();
    const moderator = await newMember();
    const { id, topic } = await BoardTopicRepository.createWithDescription(
      topicBy(ann),
      saying({ status: 'HELD' })
    );
    const seenBy = async (viewer: { id: string; isModerator: boolean } | null) =>
      (await BoardTopicRepository.findDescription(topic.id, viewer))?.id ?? null;

    expect([
      await seenBy(null),
      await seenBy({ id: ann, isModerator: false }),
      await seenBy({ id: moderator, isModerator: true }),
      (await BoardModerationRepository.findHeld(999)).some((held) => held.id === id),
    ]).toEqual([null, id, id, true]);

    await BoardModerationRepository.decide(id, {
      status: 'APPROVED',
      decidedBy: moderator,
      decidedAt: AT,
    });

    expect([await seenBy(null), await replyCountOf(topic.id)]).toEqual([id, 0]);
  });

  it('goes with its creator when they are removed, and comes back with them', async () => {
    const ann = await newMember();
    const moderator = await newMember();
    const { id, topic } = await BoardTopicRepository.createWithDescription(topicBy(ann), saying());

    await BoardModerationRepository.removeMember(ann, moderator, AT);
    const whileRemoved = await BoardTopicRepository.findDescription(topic.id, null);
    await BoardModerationRepository.restoreMember(ann);

    expect(whileRemoved).toBeNull();
    expect((await BoardTopicRepository.findDescription(topic.id, null))?.id).toBe(id);
  });

  it('stores no topic when the draft that goes with it is not waiting', async () => {
    const ann = await newMember();

    await expect(
      BoardTopicRepository.createWithDescription(
        topicBy(ann),
        saying({ attachmentId: '0'.repeat(24) })
      )
    ).rejects.toMatchObject({ name: 'DataError', code: 'NOT_FOUND' });
    expect([
      await countRows('boardTopic', { creatorId: ann }),
      await countRows('boardMessage', { authorId: ann }),
    ]).toEqual([0, 0]);
  });
});
