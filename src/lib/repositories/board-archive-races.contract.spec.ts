/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { deleteRows, readRow } from '@/test-utils/contract-db/contract-database';
import { sampleSeeder } from '@/test-utils/contract-db/sample-rows';

import { BoardArchiveRepository } from './board-archive-repository';
import { BoardMessageRepository } from './board-message-repository';
import { BoardModerationRepository } from './board-moderation-repository';

// Contract: a message written while its topic or thread is being archived is
// refused, or goes with it, on a real MongoDB. It is never left in the open.
// Each case stores its own rows. Runs only under `pnpm run test:db`.

const prefix = `__contract:${randomUUID()}:`;
const { seed, removeSeeded } = sampleSeeder(prefix);

const AT = new Date('2026-12-26T12:00:00.000Z');
const ROUNDS = 12;
const WRITERS = 3;
/** A loser waits before it runs again, so the rounds take seconds. */
const TIMEOUT_MS = 60_000;

const writerIds: string[] = [];
const storedIds: string[] = [];

const pause = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

const newWriter = async (): Promise<string> => {
  const id = await seed('user');
  writerIds.push(id);
  return id;
};

/** Post a message, and answer its id, or `null` when it was refused. */
const postIn = async (
  topicId: string,
  parentId: string | null,
  status: 'APPROVED' | 'HELD' = 'HELD'
): Promise<string | null> => {
  const authorId = await newWriter();
  try {
    const { id } = await BoardMessageRepository.create({
      topicId,
      authorId,
      parentId,
      bodyHtml: '<p>contract</p>',
      bodyText: `${prefix}raced`,
      hasLink: false,
      status,
    });
    storedIds.push(id);
    return id;
  } catch {
    return null;
  }
};

/** Write from several members at once, with the archiving a moment behind the first. */
const raceWrites = async (
  round: number,
  write: () => Promise<string | null>,
  archive: () => Promise<boolean>
): Promise<string[]> => {
  const [ids] = await Promise.all([
    Promise.all(Array.from({ length: WRITERS }, write)),
    pause(round % 6).then(archive),
  ]);
  return ids.filter((id) => id !== null);
};

afterAll(async () => {
  await deleteRows('boardMessage', { id: storedIds });
  await deleteRows('boardMember', { userId: writerIds });
  await removeSeeded();
});

describe('writing while a moderator archives (Docker Mongo contract)', () => {
  it(
    'leaves no message in the open in a topic that was archived',
    async () => {
      const leftOpen: string[] = [];
      for (let round = 0; round < ROUNDS; round++) {
        const topicId = await seed('boardTopic');
        const moderator = await seed('user');

        const stored = await raceWrites(
          round,
          () => postIn(topicId, null),
          () => BoardArchiveRepository.archiveTopic(topicId, moderator, AT)
        );

        for (const id of stored) {
          const { topicArchivedAt } = await readRow('boardMessage', id, ['topicArchivedAt']);
          leftOpen.push(...(topicArchivedAt === null ? [id] : []));
        }
      }
      expect(leftOpen).toEqual([]);
    },
    TIMEOUT_MS
  );

  it(
    'leaves no reply in the open in a thread that was archived',
    async () => {
      const leftOpen: string[] = [];
      for (let round = 0; round < ROUNDS; round++) {
        const topicId = await seed('boardTopic');
        const moderator = await seed('user');
        const parentId = await seed('boardMessage', {
          topicId,
          authorId: moderator,
          parentId: null,
        });

        const stored = await raceWrites(
          round,
          () => postIn(topicId, parentId),
          () => BoardArchiveRepository.archiveMessage(parentId, moderator, AT)
        );

        for (const id of stored) {
          const { threadArchivedAt } = await readRow('boardMessage', id, ['threadArchivedAt']);
          leftOpen.push(...(threadArchivedAt === null ? [id] : []));
        }
      }
      expect(leftOpen).toEqual([]);
    },
    TIMEOUT_MS
  );
});

describe('writing where a moderator archived (Docker Mongo contract)', () => {
  it('refuses a message in an archived topic', async () => {
    const topicId = await seed('boardTopic');
    await BoardArchiveRepository.archiveTopic(topicId, await seed('user'), AT);

    await expect(postIn(topicId, null, 'APPROVED')).resolves.toBeNull();
  });

  it('refuses a reply in an archived thread', async () => {
    const topicId = await seed('boardTopic');
    const moderator = await seed('user');
    const parentId = await seed('boardMessage', { topicId, authorId: moderator, parentId: null });
    await BoardArchiveRepository.archiveMessage(parentId, moderator, AT);

    await expect(postIn(topicId, parentId, 'APPROVED')).resolves.toBeNull();
  });

  it('takes no decision on a held message that was archived', async () => {
    const topicId = await seed('boardTopic');
    const moderator = await seed('user');
    const held = await seed('boardMessage', {
      topicId,
      authorId: moderator,
      parentId: null,
      status: 'HELD',
    });
    await BoardArchiveRepository.archiveMessage(held, moderator, AT);

    await expect(
      BoardModerationRepository.decide(held, {
        status: 'APPROVED',
        decidedBy: moderator,
        decidedAt: AT,
      })
    ).resolves.toBeNull();
  });
});
