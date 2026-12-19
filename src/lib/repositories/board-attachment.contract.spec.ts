/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import type { BoardMessageStatus } from '@/lib/constants/board';
import { prisma } from '@/lib/prisma';
import type { CreateBoardAttachmentData } from '@/lib/types/domain/board-attachment';

import { BoardAttachmentRepository } from './board-attachment-repository';
import { BoardMessageRepository } from './board-message-repository';
import { BoardTopicRepository } from './board-topic-repository';

// Contract: a member holds one draft at a time on a real MongoDB, even when
// two are created at once; what is posted is no draft; and a re-encode run
// and its callback are each won once. Runs only under `pnpm run test:db`.

const prefix = `__contract:${randomUUID()}:`;
const NOW = new Date('2026-12-19T09:00:00.000Z');

const userIds = new Map<string, string>();
const idOf = (name: string): string => userIds.get(name) ?? '';
let topicId = '';

const dataFor = (name: string): CreateBoardAttachmentData => ({
  authorId: idOf(name),
  kind: 'AUDIO',
  fileName: 'take.mp3',
  uploadKey: `uploads/${idOf(name)}/${randomUUID()}`,
  uploadBytes: 2048,
  uploadType: 'audio/mpeg',
});

/** A draft of this author's, which must be theirs to create. */
const draftFor = async (name: string): Promise<string> => {
  const created = await BoardAttachmentRepository.createDraft(dataFor(name), NOW);
  if (created.status !== 'created') {
    throw new Error(`${name} already holds a draft`);
  }

  return created.attachment.id;
};

/** Post a draft with a new message of its author's, as the message repository will. */
const post = async (name: string, attachmentId: string, status: BoardMessageStatus) => {
  const { id: messageId } = await BoardMessageRepository.create({
    topicId,
    authorId: idOf(name),
    parentId: null,
    bodyHtml: '<p>contract</p>',
    bodyText: `${prefix}text`,
    hasLink: false,
    status,
  });
  await prisma.boardAttachment.update({ where: { id: attachmentId }, data: { messageId } });

  return messageId;
};

const wins = (outcomes: boolean[]): number => outcomes.filter(Boolean).length;

beforeAll(async () => {
  // Serial creates: concurrent first writes race the read-back on a fresh collection.
  for (const name of ['ann', 'bob', 'cat', 'dee', 'eve', 'fay', 'gus']) {
    const { id } = await prisma.user.create({
      data: { email: `${prefix}${name}@example.com`, username: `${prefix}${name}` },
      select: { id: true },
    });
    userIds.set(name, id);
  }
  // The schema's unique index, which `prisma db push` makes everywhere but
  // here: a first write to a member row that two transactions both make
  // collides on it. Creating it again is a no-op.
  await prisma.$runCommandRaw({
    createIndexes: 'BoardMember',
    indexes: [{ key: { userId: 1 }, name: 'BoardMember_userId_key', unique: true }],
  });
  await prisma.boardMember.create({ data: { userId: idOf('bob') } });
  ({ id: topicId } = await BoardTopicRepository.create({
    creatorId: idOf('ann'),
    title: `${prefix}topic`,
    description: '',
    category: 'GENERAL',
    tags: [],
    accent: 'yellow',
  }));
});

afterAll(async () => {
  const mine = { in: [...userIds.values()] };
  await prisma.boardAttachment.deleteMany({ where: { authorId: mine } });
  await prisma.boardMessage.deleteMany({ where: { authorId: mine } });
  await prisma.boardTopic.deleteMany({ where: { creatorId: mine } });
  await prisma.boardMember.deleteMany({ where: { userId: mine } });
  await prisma.user.deleteMany({ where: { id: mine } });
  await prisma.$disconnect();
});

describe('board attachments (Docker Mongo contract)', () => {
  it('refuses an author a second draft, and keeps the first as theirs', async () => {
    const first = await draftFor('ann');

    await expect(BoardAttachmentRepository.createDraft(dataFor('ann'), NOW)).resolves.toEqual({
      status: 'taken',
    });
    await expect(BoardAttachmentRepository.findDraftOf(idOf('ann'))).resolves.toMatchObject({
      id: first,
      messageId: null,
    });
  });

  it.each([
    ['who has a member row', 'bob'],
    ['who has no member row yet', 'gus'],
  ])('keeps one of two drafts created at once by an author %s', async (_standing, name) => {
    const outcomes = await Promise.all(
      [dataFor(name), dataFor(name)].map((data) => BoardAttachmentRepository.createDraft(data, NOW))
    );

    expect(outcomes.map(({ status }) => status).toSorted()).toEqual(['created', 'taken']);
    await expect(prisma.boardAttachment.count({ where: { authorId: idOf(name) } })).resolves.toBe(
      1
    );
  });

  it('counts a posted attachment as no draft, so its author can make the next', async () => {
    const posted = await draftFor('cat');
    const messageId = await post('cat', posted, 'APPROVED');

    await expect(BoardAttachmentRepository.findDraftOf(idOf('cat'))).resolves.toBeNull();
    await expect(BoardAttachmentRepository.findByMessageIds([messageId])).resolves.toMatchObject([
      { id: posted },
    ]);
    await expect(BoardAttachmentRepository.createDraft(dataFor('cat'), NOW)).resolves.toMatchObject(
      { status: 'created' }
    );
  });

  it('finds what an author posted in approved messages, and nothing held or still a draft', async () => {
    const approved = await draftFor('dee');
    await post('dee', approved, 'APPROVED');
    const held = await draftFor('dee');
    await post('dee', held, 'HELD');
    await draftFor('dee');

    const found = await BoardAttachmentRepository.findApprovedByAuthor(idOf('dee'));

    expect(found.map(({ id }) => id)).toEqual([approved]);
  });

  it('lets one of two runners begin a pending re-encode', async () => {
    const id = await draftFor('eve');
    await BoardAttachmentRepository.markReencodePending(id, NOW);

    const began = await Promise.all([
      BoardAttachmentRepository.beginReencodeRun(id, NOW),
      BoardAttachmentRepository.beginReencodeRun(id, NOW),
    ]);

    expect(wins(began)).toBe(1);
  });

  it('lets one of two callbacks claim a processing re-encode by its token', async () => {
    const id = await draftFor('fay');
    await BoardAttachmentRepository.markReencodePending(id, NOW);
    await BoardAttachmentRepository.beginReencodeRun(id, NOW);
    await BoardAttachmentRepository.setReencodeJobToken(id, 'token-1');

    const claimed = await Promise.all([
      BoardAttachmentRepository.claimReencodeJobToken(id, 'token-1'),
      BoardAttachmentRepository.claimReencodeJobToken(id, 'token-1'),
    ]);

    expect(wins(claimed)).toBe(1);
  });
});
