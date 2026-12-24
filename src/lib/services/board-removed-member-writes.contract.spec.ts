/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';
import { setTimeout as pause } from 'node:timers/promises';
import { isDeepStrictEqual } from 'node:util';

import { MongoError } from 'mongodb';

import { BoardModerationRepository } from '@/lib/repositories/board-moderation-repository';
import type { BoardViewer } from '@/lib/types/domain/board';
import { DataError } from '@/lib/types/domain/errors';
import {
  deleteRows,
  findRows,
  insertRow,
  readRow,
} from '@/test-utils/contract-db/contract-database';
import type { SeedRow } from '@/test-utils/contract-db/documents';
import { withFailingTransactionStep } from '@/test-utils/contract-db/failing-step';
import { sampleSeeder } from '@/test-utils/contract-db/sample-rows';

import { BoardMessageService } from './board-message-service';
import { BoardTopicService } from './board-topic-service';
import { BoardViewerService } from './board-viewer-service';

// Contract: a member removed from the board while a write of theirs is on its
// way is refused that write, or has it hidden with the rest, on a real
// MongoDB. Each write is sent as its action sends it: the viewer is read
// first, and the service checks only that earlier viewer (`runBoardAction`),
// so the refusal can only come from the write's own transaction. Each case
// stores its own rows, and the removal is the moderator's own write, not a
// seeded row: it is the other transaction. Runs only under `pnpm run test:db`.
//
// Proved on 2026-12-23 by taking the claim out of `claimWritingMember` and
// leaving its read: the two race cases then failed on three runs out of
// three (14 to 17 messages and 24 to 27 topics of 36 left for a reader), and
// passed on five out of five with it. The offsets were tuned on these
// writes: with the claim out, a message was left when the removal started
// 2 to 6 ms after the request, and a topic from 2 ms before it to 5 ms after.

const prefix = `__contract:${randomUUID()}:`;
const { seed, removeSeeded } = sampleSeeder(prefix);

const AT = new Date('2026-12-23T12:00:00.000Z');
const ROUNDS = 36;
/** When the removal starts, in ms after the member's request: negative is before it. */
const REMOVAL_OFFSETS_MS = [-2, -1, 0, 1, 2, 3, 4, 5, 6];
/** A loser waits before it runs again, so the rounds take seconds. */
const TIMEOUT_MS = 60_000;

/** What a refused member is told: what the action reads off the error. */
const REFUSED = {
  code: 'INVALID_INPUT',
  message: 'You were removed from the message board. You can still read it.',
  cause: undefined,
};

interface Scene {
  userId: string;
  username: string;
  moderatorId: string;
  /** Someone else's topic, and the one public message it holds and counts. */
  topicId: string;
  messageId: string;
}

const memberIds: string[] = [];

/**
 * A member in good standing beside someone else's topic and message.
 *
 * @param memberRow - What their member row holds; `null` for a member who
 *   never needed a row.
 */
type MemberFields = Partial<SeedRow<'boardMember'>>;
const seedScene = async (memberRow: MemberFields | null = null): Promise<Scene> => {
  const username = `${prefix}member-${randomUUID()}`;
  const userId = await seed('user', { username });
  memberIds.push(userId);
  if (memberRow !== null) {
    await insertRow('boardMember', { ...memberRow, userId });
  }
  const otherId = await seed('user');
  const topicId = await seed('boardTopic', { creatorId: otherId, replyCount: 1 });
  const messageId = await seed('boardMessage', {
    topicId,
    authorId: otherId,
    parentId: null,
    decidedBy: null,
  });
  return { userId, username, moderatorId: await seed('user'), topicId, messageId };
};

/** The viewer as `runBoardAction` reads it from the session's user. */
const viewerOf = ({ userId, username }: Scene): Promise<BoardViewer> =>
  BoardViewerService.resolve({ id: userId, username, role: 'user' });

const remove = ({ userId, moderatorId }: Scene): Promise<void> =>
  BoardModerationRepository.removeMember(userId, moderatorId, AT);

interface BoardWrite {
  name: string;
  /** The member's request, with the viewer read for it. */
  send: (viewer: BoardViewer, scene: Scene) => Promise<unknown>;
  /** For each row the request stored, the stamp that hides it, or `null` where none does. */
  stored: (scene: Scene) => Promise<Array<Date | null>>;
}

const MESSAGE: BoardWrite = {
  name: 'a message',
  send: (viewer, { topicId }) =>
    BoardMessageService.post(viewer, {
      topicId,
      parentId: null,
      bodyHtml: '<p>contract</p>',
      attachmentId: null,
    }),
  stored: async ({ userId }) =>
    (await findRows('boardMessage', { authorId: userId }, ['hiddenAt'])).map(
      ({ hiddenAt }) => hiddenAt
    ),
};
const TOPIC: BoardWrite = {
  name: 'a new topic',
  send: (viewer) =>
    BoardTopicService.create(viewer, {
      title: `${prefix}${randomUUID()}`,
      description: '',
      category: 'GENERAL',
      tags: [],
    }),
  stored: async ({ userId }) =>
    (await findRows('boardTopic', { creatorId: userId }, ['creatorRemovedAt'])).map(
      ({ creatorRemovedAt }) => creatorRemovedAt
    ),
};
const VOTE: BoardWrite = {
  name: 'a vote',
  send: (viewer, { messageId }) => BoardMessageService.vote(viewer, messageId, 1),
  // A removal hides no vote, so one that is stored stays.
  stored: async ({ userId }) =>
    (await findRows('boardVote', { userId }, ['value'])).map(() => null),
};
const WRITES = [MESSAGE, TOPIC, VOTE];

/** `'stored'`, or what the request was refused with. */
const outcomeOf = (sending: Promise<unknown>): Promise<unknown> =>
  sending.then(
    () => 'stored',
    (error: unknown) =>
      error instanceof DataError
        ? { code: error.code, message: error.message, cause: error.cause }
        : error
  );

afterAll(async () => {
  await deleteRows('boardVote', { userId: memberIds });
  await deleteRows('boardMessage', { authorId: memberIds });
  await deleteRows('boardTopic', { creatorId: memberIds });
  await deleteRows('boardMember', { userId: memberIds });
  await removeSeeded();
});

describe('a write by a member removed after their viewer was read (Docker Mongo contract)', () => {
  it.each(WRITES)('refuses $name, and stores nothing', async ({ send, stored }) => {
    const scene = await seedScene();
    const viewer = await viewerOf(scene);
    await remove(scene);

    const outcome = await outcomeOf(send(viewer, scene));

    expect({ readAsRemoved: viewer.isRemoved, outcome, stored: await stored(scene) }).toEqual({
      readAsRemoved: false,
      outcome: REFUSED,
      stored: [],
    });
  });

  // The transaction's first write loses to the removal as a write conflict
  // would have it lose, the removal commits, and MongoDB's driver runs the
  // work again: that second attempt has to read the member row afresh.
  it.each(WRITES)('refuses $name on the attempt that runs again', async ({ send, stored }) => {
    const scene = await seedScene({ updatedAt: AT });
    const viewer = await viewerOf(scene);
    const lost = new MongoError('lost a write conflict');
    lost.addErrorLabel('TransientTransactionError');

    const outcome = await outcomeOf(
      withFailingTransactionStep(
        {
          model: 'boardMember',
          operation: 'update',
          error: lost,
          beforeFailing: () => remove(scene),
        },
        () => send(viewer, scene)
      )
    );

    expect({ outcome, stored: await stored(scene) }).toEqual({ outcome: REFUSED, stored: [] });
  });

  // An admin who lets a member back leaves `removedAt` on the row, as null.
  it.each(WRITES)('stores $name by a member who was let back', async ({ send, stored }) => {
    const scene = await seedScene({ removedAt: null, removedBy: null });

    const outcome = await outcomeOf(send(await viewerOf(scene), scene));

    expect({ outcome, stored: await stored(scene) }).toEqual({ outcome: 'stored', stored: [null] });
  });
});

describe('a member removed while their write is on its way (Docker Mongo contract)', () => {
  // A vote has no case here: a removal leaves votes alone, so a vote stored
  // just before it and one that slipped past it are the same rows.
  it.each([MESSAGE, TOPIC])(
    'leaves $name hidden or refused, never for a reader to see',
    async ({ send, stored }) => {
      const left: object[] = [];
      for (let round = 0; round < ROUNDS; round++) {
        const offset = REMOVAL_OFFSETS_MS[round % REMOVAL_OFFSETS_MS.length] ?? 0;
        // Every other member has a row, stamped in the millisecond of the
        // race: the write that claims it must still change it.
        const stamp = new Date();
        const scene = await seedScene(round % 2 === 0 ? { updatedAt: stamp } : null);

        vi.useFakeTimers({ now: stamp, toFake: ['Date'] });
        const [outcome] = await Promise.all([
          pause(Math.max(0, -offset)).then(async () =>
            outcomeOf(send(await viewerOf(scene), scene))
          ),
          pause(Math.max(0, offset)).then(() => remove(scene)),
        ]).finally(() => vi.useRealTimers());

        left.push({
          visible: (await stored(scene)).filter((hiddenAt) => hiddenAt === null).length,
          counted: (await readRow('boardTopic', scene.topicId, ['replyCount'])).replyCount,
          // Stored, or refused in the words written for the member: nothing else.
          unexpected: outcome === 'stored' || isDeepStrictEqual(outcome, REFUSED) ? null : outcome,
        });
      }

      expect(left).toEqual(
        Array.from({ length: ROUNDS }, () => ({ visible: 0, counted: 1, unexpected: null }))
      );
    },
    TIMEOUT_MS
  );
});
