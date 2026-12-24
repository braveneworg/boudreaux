/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { deleteRows, findRows, readRow } from '@/test-utils/contract-db/contract-database';
import { sampleSeeder } from '@/test-utils/contract-db/sample-rows';

import { BoardModerationRepository } from './board-moderation-repository';

// Contract: moderators who act at the same moment leave the board's rows
// agreeing, on a real MongoDB. Members who race on messages and votes are in
// `board-writes.contract.spec.ts`. Each case stores its own rows. Runs only
// under `pnpm run test:db`.
//
// Proved on 2026-12-20, five runs out of five each: the first case fails
// without the `status: 'HELD'` in `BoardModerationRepository.decide`, the
// others without the transaction. The numbers that make the race were tuned on
// this write path: 1 or 3 ms apart, the second case passed some runs without
// the transaction. A writer that loses runs again until it is through.
//
// A member removed while others post in the same topic has no case: at no
// timing tried (1 to 6 ms apart) did one fail without the transaction, so it
// would have proved nothing. A member removed while their own write is on
// its way is in `services/board-removed-member-writes.contract.spec.ts`.

const prefix = `__contract:${randomUUID()}:`;
const { seed, removeSeeded } = sampleSeeder(prefix);

const AT = new Date('2026-12-20T12:00:00.000Z');
const ROUNDS = 16;
const MODERATORS = 5;
const STAGGER_MS = 2;
/** A loser waits before it runs again, so the rounds take seconds. */
const TIMEOUT_MS = 60_000;

const pause = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

/** Run the writes at once, each starting a moment after the one before. */
const race = <T>(writes: Array<() => Promise<T>>): Promise<T[]> =>
  Promise.all(
    writes.map(async (write, index) => {
      await pause(index * STAGGER_MS);
      return write();
    })
  );

const approve = (
  id: string,
  decidedBy: string
): ReturnType<typeof BoardModerationRepository.decide> =>
  BoardModerationRepository.decide(id, { status: 'APPROVED', decidedBy, decidedAt: AT });

const topicCount = async (id: string): Promise<number> =>
  (await readRow('boardTopic', id, ['replyCount'])).replyCount;

const holdMessage = (topicId: string, authorId: string): Promise<string> =>
  seed('boardMessage', { topicId, authorId, parentId: null, decidedBy: null, status: 'HELD' });

const removedIds: string[] = [];

/** A member, with a topic of theirs that holds one public message of theirs. */
const seedMember = async (): Promise<{ userId: string; topicId: string; messageId: string }> => {
  const userId = await seed('user');
  removedIds.push(userId);
  const topicId = await seed('boardTopic', { creatorId: userId, replyCount: 1 });
  const messageId = await seed('boardMessage', { topicId, authorId: userId, parentId: null });
  return { userId, topicId, messageId };
};

afterAll(async () => {
  await deleteRows('boardMember', { userId: removedIds });
  await removeSeeded();
});

describe('moderators who act at once (Docker Mongo contract)', () => {
  it(
    'take one decision on a message, and the others learn it is taken',
    async () => {
      for (let round = 0; round < ROUNDS; round++) {
        const topicId = await seed('boardTopic');
        const id = await holdMessage(topicId, await seed('user'));
        const moderators = await Promise.all(
          Array.from({ length: MODERATORS }, () => seed('user'))
        );

        const answers = await race(moderators.map((moderator) => () => approve(id, moderator)));

        const taken = answers.filter((answer) => answer !== null);
        const { decidedBy } = await readRow('boardMessage', id, ['decidedBy']);
        expect(taken.map((answer) => answer.decidedBy)).toEqual([decidedBy]);
        await expect(topicCount(topicId)).resolves.toBe(1);
      }
    },
    TIMEOUT_MS
  );

  it(
    'count every message when they approve several in one topic',
    async () => {
      for (let round = 0; round < ROUNDS; round++) {
        const topicId = await seed('boardTopic');
        const authorId = await seed('user');
        const ids: string[] = [];
        for (let index = 0; index < MODERATORS; index++) {
          ids.push(await holdMessage(topicId, authorId));
        }

        await race(ids.map((id) => () => approve(id, authorId)));

        await expect(topicCount(topicId)).resolves.toBe(MODERATORS);
      }
    },
    TIMEOUT_MS
  );

  it(
    'leave a member wholly removed or wholly let back when they do both',
    async () => {
      for (let round = 0; round < ROUNDS; round++) {
        const { userId, topicId, messageId } = await seedMember();

        await race([
          () => BoardModerationRepository.removeMember(userId, userId, AT),
          () => BoardModerationRepository.restoreMember(userId),
          () => BoardModerationRepository.removeMember(userId, userId, AT),
          () => BoardModerationRepository.restoreMember(userId),
        ]);

        const [member] = await findRows('boardMember', { userId }, ['removedAt']);
        const removedAt = member?.removedAt ?? null;
        const { hiddenAt } = await readRow('boardMessage', messageId, ['hiddenAt']);
        const { creatorRemovedAt } = await readRow('boardTopic', topicId, ['creatorRemovedAt']);
        expect({ hiddenAt, creatorRemovedAt, counted: await topicCount(topicId) }).toEqual({
          hiddenAt: removedAt,
          creatorRemovedAt: removedAt,
          counted: removedAt === null ? 1 : 0,
        });
      }
    },
    TIMEOUT_MS
  );
});
