/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { prisma } from '@/lib/prisma';

import { BoardMemberRepository } from './board-member-repository';

// Contract: who may attach is stored and listed as the repository says on a
// real MongoDB, and a member row written before the fields existed reads as
// one who may not. Runs only under `pnpm run test:db`.

const prefix = `__contract:${randomUUID()}:`;
const FIRST = new Date('2026-12-17T09:00:00.000Z');
const LATER = new Date('2026-12-18T09:00:00.000Z');

const userIds = new Map<string, string>();
const idOf = (name: string): string => userIds.get(name) ?? '';

/** A member row as one stored before the attach fields existed: without any of them. */
const insertLegacyRow = async (name: string): Promise<void> => {
  await prisma.$runCommandRaw({
    insert: 'BoardMember',
    documents: [
      {
        userId: { $oid: idOf(name) },
        role: 'MEMBER',
        createdAt: { $date: FIRST.toISOString() },
        updatedAt: { $date: FIRST.toISOString() },
      },
    ],
  });
};

/** The usernames of this spec's members who may attach, in the order listed. */
const listed = async (): Promise<string[]> =>
  (await BoardMemberRepository.findAllowedToAttach())
    .filter(({ userId }) => [...userIds.values()].includes(userId))
    .map(({ user }) => (user.username ?? '').replace(prefix, ''));

const stampsOf = async (name: string): Promise<(Date | string | null)[] | null> => {
  const row = await BoardMemberRepository.findByUserId(idOf(name));

  return row && [row.attachAllowedAt, row.attachAllowedBy, row.attachExemptAt, row.attachExemptBy];
};

beforeAll(async () => {
  // Serial creates: concurrent first writes race the read-back on a fresh collection.
  for (const name of ['ann', 'bob', 'cat', 'dee', 'eve', 'mod']) {
    const { id } = await prisma.user.create({
      data: { email: `${prefix}${name}@example.com`, username: `${prefix}${name}` },
      select: { id: true },
    });
    userIds.set(name, id);
  }

  await insertLegacyRow('ann');
  await insertLegacyRow('cat');
  await BoardMemberRepository.allowAttaching(idOf('bob'), idOf('mod'), FIRST);
  await BoardMemberRepository.allowAttaching(idOf('cat'), idOf('mod'), LATER);
  await BoardMemberRepository.allowAttaching(idOf('dee'), idOf('mod'), LATER);
  await BoardMemberRepository.setAttachExempt(idOf('dee'), { by: idOf('mod'), at: LATER });
  await BoardMemberRepository.disallowAttaching(idOf('dee'));
});

afterAll(async () => {
  const mine = { in: [...userIds.values()] };
  await prisma.boardMember.deleteMany({ where: { userId: mine } });
  await prisma.user.deleteMany({ where: { id: mine } });
  await prisma.$disconnect();
});

describe('who may attach (Docker Mongo contract)', () => {
  it('lists the members let attach, the most recently let first, and no one else', async () => {
    await expect(listed()).resolves.toEqual(['cat', 'bob']);
  });

  it('reads a row stored before the fields existed as one who may not attach', async () => {
    await expect(stampsOf('ann')).resolves.toEqual([null, null, null, null]);
  });

  it('lets a member with a row from before the fields existed attach', async () => {
    await expect(stampsOf('cat')).resolves.toEqual([LATER, idOf('mod'), null, null]);
  });

  it('clears the allowance and the exemption together when the leave is taken back', async () => {
    await expect(stampsOf('dee')).resolves.toEqual([null, null, null, null]);
  });

  it('stamps an exemption, and clears it again', async () => {
    await BoardMemberRepository.setAttachExempt(idOf('bob'), { by: idOf('mod'), at: LATER });
    const exempted = await stampsOf('bob');
    await BoardMemberRepository.setAttachExempt(idOf('bob'), null);

    expect([exempted, await stampsOf('bob')]).toEqual([
      [FIRST, idOf('mod'), LATER, idOf('mod')],
      [FIRST, idOf('mod'), null, null],
    ]);
  });

  it('makes no row for a user who has none when their leave is taken back', async () => {
    await BoardMemberRepository.disallowAttaching(idOf('eve'));

    await expect(stampsOf('eve')).resolves.toBeNull();
  });
});
