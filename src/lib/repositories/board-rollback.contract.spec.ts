/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { deleteRows } from '@/test-utils/contract-db/contract-database';
import { itUndoesEach, type RollbackCase } from '@/test-utils/contract-db/failing-write';
import { sampleSeeder } from '@/test-utils/contract-db/sample-rows';

import { BoardAttachmentRepository } from './board-attachment-repository';
import { BoardMessageRepository } from './board-message-repository';
import { BoardModerationRepository } from './board-moderation-repository';
import { BoardTopicRepository } from './board-topic-repository';
import { BoardVoteRepository } from './board-vote-repository';

// Contract: a board write that fails at a late step leaves every row as it
// was, on a real MongoDB. Each case stores its own rows. Runs only under
// `pnpm run test:db`.

const prefix = `__contract:${randomUUID()}:`;
const { seed, removeSeeded } = sampleSeeder(prefix);

const NOW = new Date('2026-12-20T12:00:00.000Z');

const writerIds: string[] = [];
/** A user whose write claims their member row, which a broken rollback would leave. */
const seedWriter = async (): Promise<string> => {
  const userId = await seed('user');
  writerIds.push(userId);
  return userId;
};

const CASES: RollbackCase[] = [
  {
    name: 'a draft that fails after its author has a member row',
    prepare: async () => {
      const authorId = await seedWriter();
      return {
        step: { model: 'boardAttachment', operation: 'create' },
        places: [
          { model: 'boardMember', match: { userId: authorId } },
          { model: 'boardAttachment', match: { authorId } },
        ],
        write: () =>
          BoardAttachmentRepository.createDraft(
            {
              authorId,
              kind: 'AUDIO',
              fileName: 'a.mp3',
              uploadKey: `${prefix}draft`,
              uploadBytes: 10,
              uploadType: 'audio/mpeg',
            },
            NOW
          ),
      };
    },
  },
  {
    name: 'a reply with an attachment that fails at its last count',
    prepare: async () => {
      const authorId = await seedWriter();
      const topicId = await seed('boardTopic');
      const parentId = await seed('boardMessage', { topicId, parentId: null });
      const draftId = await seed('boardAttachment', { authorId, messageId: null });
      return {
        step: { model: 'boardMessage', operation: 'update' },
        places: [
          { model: 'boardMember', match: { userId: authorId } },
          { model: 'boardTopic', match: { id: topicId } },
          { model: 'boardMessage', match: { topicId } },
          { model: 'boardAttachment', match: { authorId } },
        ],
        write: () =>
          BoardMessageRepository.create(
            {
              topicId,
              authorId,
              parentId,
              bodyHtml: '<p>contract</p>',
              bodyText: 'contract',
              hasLink: false,
              status: 'APPROVED',
            },
            draftId
          ),
      };
    },
  },
  {
    name: 'a topic that fails after its creator has a member row',
    prepare: async () => {
      const creatorId = await seedWriter();
      return {
        step: { model: 'boardTopic', operation: 'create' },
        places: [
          { model: 'boardMember', match: { userId: creatorId } },
          { model: 'boardTopic', match: { creatorId } },
        ],
        write: () =>
          BoardTopicRepository.create({
            creatorId,
            title: `${prefix}topic`,
            description: '',
            category: 'GENERAL',
            tags: [],
            accent: 'pink',
          }),
      };
    },
  },
  {
    name: 'an approval that fails at its last count',
    prepare: async () => {
      const topicId = await seed('boardTopic');
      const parentId = await seed('boardMessage', { topicId, parentId: null });
      const authorId = await seed('user');
      const id = await seed('boardMessage', { topicId, parentId, authorId, status: 'HELD' });
      return {
        step: { model: 'boardMessage', operation: 'update' },
        places: [
          { model: 'boardTopic', match: { id: topicId } },
          { model: 'boardMessage', match: { topicId } },
        ],
        write: () =>
          BoardModerationRepository.decide(id, {
            status: 'APPROVED',
            decidedBy: authorId,
            decidedAt: NOW,
          }),
      };
    },
  },
  {
    name: 'the removal of a member that fails at their topics',
    prepare: async () => {
      const userId = await seed('user');
      const topicId = await seed('boardTopic', { creatorId: userId });
      await seed('boardMessage', { topicId, authorId: userId, parentId: null });
      return {
        step: { model: 'boardTopic', operation: 'updateMany' },
        places: [
          { model: 'boardMember', match: { userId } },
          { model: 'boardMessage', match: { topicId } },
          { model: 'boardTopic', match: { id: topicId } },
        ],
        write: () => BoardModerationRepository.removeMember(userId, userId, NOW),
      };
    },
  },
  {
    name: 'the return of a member that fails at their topics',
    prepare: async () => {
      const userId = await seed('user');
      await seed('boardMember', { userId, removedAt: NOW });
      const topicId = await seed('boardTopic', { creatorId: userId, creatorRemovedAt: NOW });
      await seed('boardMessage', { topicId, authorId: userId, parentId: null, hiddenAt: NOW });
      return {
        step: { model: 'boardTopic', operation: 'updateMany' },
        places: [
          { model: 'boardMember', match: { userId } },
          { model: 'boardMessage', match: { topicId } },
          { model: 'boardTopic', match: { id: topicId } },
        ],
        write: () => BoardModerationRepository.restoreMember(userId),
      };
    },
  },
  {
    // The counts come last, and are read before they are written. The write
    // itself is a message update, as the first step is, so the read is failed.
    name: 'a vote that fails while its message is recounted',
    prepare: async () => {
      const topicId = await seed('boardTopic');
      const messageId = await seed('boardMessage', { topicId, parentId: null });
      const userId = await seedWriter();
      return {
        step: { model: 'boardVote', operation: 'count' },
        places: [
          { model: 'boardMember', match: { userId } },
          { model: 'boardMessage', match: { topicId } },
          { model: 'boardVote', match: { messageId } },
        ],
        write: () => BoardVoteRepository.cast({ messageId, topicId, userId, value: 1 }),
      };
    },
  },
];

afterAll(async () => {
  await deleteRows('boardVote', { userId: writerIds });
  await deleteRows('boardMessage', { authorId: writerIds });
  await deleteRows('boardTopic', { creatorId: writerIds });
  await deleteRows('boardMember', { userId: writerIds });
  await removeSeeded();
});

describe('a board write that fails part-way (Docker Mongo contract)', () => {
  itUndoesEach(CASES);
});
