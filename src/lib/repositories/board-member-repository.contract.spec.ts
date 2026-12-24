/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { deleteRows, findRows, readRow } from '@/test-utils/contract-db/contract-database';
import { sampleSeeder } from '@/test-utils/contract-db/sample-rows';

import { BoardMemberRepository } from './board-member-repository';
import { BoardVoteRepository } from './board-vote-repository';

// Contract: a member's row and a member's vote on a real MongoDB, where no
// other board contract has it. Who may attach is in
// `board-attaching.contract.spec.ts`, and what a vote does to the counts in
// `board-writes.contract.spec.ts`. Runs only under `pnpm run test:db`.

const prefix = `__contract:${randomUUID()}:`;
const { seed, removeSeeded } = sampleSeeder(prefix);
const ABSENT = '0'.repeat(24);
const LONG_AGO = new Date('2020-01-01T00:00:00.000Z');
const AT = new Date('2026-01-01T00:00:00.000Z');
const LATER = new Date('2026-02-01T00:00:00.000Z');

const users = { moderator: '', removed: '', plain: '', known: '', fresh: '', voter: '' };
const vote = { id: '', messageId: '', topicId: '' };
const NAME = `${prefix}Mod (one)`;

beforeAll(async () => {
  users.moderator = await seed('user', { username: NAME, email: `${prefix}mod@example.com` });
  users.removed = await seed('user', { username: null });
  users.plain = await seed('user');
  users.fresh = await seed('user');
  users.voter = await seed('user');
  users.known = await seed('user');
  await seed('boardMember', { userId: users.moderator, role: 'MODERATOR', updatedAt: AT });
  await seed('boardMember', { userId: users.removed, removedAt: AT, updatedAt: LATER });
  await seed('boardMember', { userId: users.plain, removedBy: undefined, updatedAt: LATER });
  await seed('boardMember', {
    userId: users.known,
    announcementsReadAt: AT,
    createdAt: LONG_AGO,
    updatedAt: LONG_AGO,
  });
  vote.topicId = await seed('boardTopic');
  vote.messageId = await seed('boardMessage', { topicId: vote.topicId });
  vote.id = await seed('boardVote', {
    messageId: vote.messageId,
    topicId: vote.topicId,
    userId: users.voter,
    value: -1,
    createdAt: LONG_AGO,
  });
});

afterAll(async () => {
  // The voter's row is the one their vote claimed.
  await deleteRows('boardMember', { userId: [users.fresh, users.voter] });
  await deleteRows('boardVote', { userId: users.voter });
  await removeSeeded();
});

describe('BoardMemberRepository (Docker Mongo contract)', () => {
  it('makes a member’s row with what it is told and the defaults', async () => {
    await BoardMemberRepository.markAnnouncementsRead(users.fresh, AT);

    expect(await BoardMemberRepository.findByUserId(users.fresh)).toEqual({
      id: expect.stringMatching(/^[0-9a-f]{24}$/),
      userId: users.fresh,
      role: 'MEMBER',
      removedAt: null,
      removedBy: null,
      announcementsReadAt: AT,
      attachAllowedAt: null,
      attachAllowedBy: null,
      attachExemptAt: null,
      attachExemptBy: null,
      createdAt: expect.any(Date),
      updatedAt: expect.any(Date),
    });
  });

  it('answers null for a user who never needed a row', async () => {
    expect(await BoardMemberRepository.findByUserId(ABSENT)).toBeNull();
  });

  it('writes over a stored row, keeping the rest and moving its update stamp', async () => {
    await BoardMemberRepository.setRole(users.known, 'MODERATOR');

    const rows = await findRows('boardMember', { userId: users.known }, [
      'role',
      'announcementsReadAt',
      'createdAt',
      'updatedAt',
    ]);
    expect(rows).toEqual([
      {
        role: 'MODERATOR',
        announcementsReadAt: AT,
        createdAt: LONG_AGO,
        updatedAt: expect.any(Date),
      },
    ]);
    expect(rows.map(({ updatedAt }) => updatedAt > LONG_AGO)).toEqual([true]);
  });

  it('lists moderators and removed members with a name alone, the last changed first', async () => {
    const mine = new Set([users.moderator, users.removed, users.plain]);

    const listed = await BoardMemberRepository.findModeratorsAndRemoved();

    expect(
      listed.flatMap(({ userId, role, user }) => (mine.has(userId) ? [{ userId, role, user }] : []))
    ).toEqual([
      { userId: users.removed, role: 'MEMBER', user: { username: null } },
      { userId: users.moderator, role: 'MODERATOR', user: { username: NAME } },
    ]);
  });

  it('finds users by their whole usernames, whatever the case, as text', async () => {
    const author = { id: users.moderator, username: NAME, email: `${prefix}mod@example.com` };

    expect([
      await BoardMemberRepository.findAuthorsByUsernames([NAME.toUpperCase(), 'nobody']),
      await BoardMemberRepository.findAuthorsByUsernames([NAME.slice(0, -1)]),
      await BoardMemberRepository.findAuthorsByUsernames([]),
      await BoardMemberRepository.findAuthorsByIds([]),
    ]).toEqual([[author], [], [], []]);
  });
});

describe('BoardVoteRepository (Docker Mongo contract)', () => {
  it('counts a switched vote as cast when it was switched', async () => {
    const { id, messageId, topicId } = vote;
    const recentVotes = async (): Promise<number | undefined> =>
      (await BoardVoteRepository.countByTopicSince(AT)).find((topic) => topic.topicId === topicId)
        ?.count;
    const before = await recentVotes();

    await BoardVoteRepository.cast({ messageId, topicId, userId: users.voter, value: 1 });

    const stored = await readRow('boardVote', id, ['value', 'createdAt']);
    expect([stored.value, stored.createdAt > AT]).toEqual([1, true]);
    expect([before, await recentVotes()]).toEqual([undefined, 1]);
  });

  it('refuses a vote on a message that is not stored, and stores none', async () => {
    const lost = { messageId: ABSENT, topicId: ABSENT, userId: users.voter, value: 1 } as const;

    await expect(BoardVoteRepository.cast(lost)).rejects.toMatchObject({
      name: 'DataError',
      code: 'NOT_FOUND',
    });
    expect(await BoardVoteRepository.findByUser(users.voter, [ABSENT])).toEqual([]);
  });

  it('answers no votes when no message is named', async () => {
    expect(await BoardVoteRepository.findByUser(users.voter, [])).toEqual([]);
  });
});
