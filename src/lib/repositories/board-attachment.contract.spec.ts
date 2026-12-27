/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import type { BoardMessageStatus } from '@/lib/constants/board';
import type { CreateBoardAttachmentData } from '@/lib/types/domain/board-attachment';
import type { CreateBoardMessageData } from '@/lib/types/domain/board-records';
import { countRows, deleteRows, insertRow } from '@/test-utils/contract-db/contract-database';

import { BoardArchiveRepository } from './board-archive-repository';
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

const messageBy = (name: string, status: BoardMessageStatus): CreateBoardMessageData => ({
  topicId,
  authorId: idOf(name),
  parentId: null,
  bodyHtml: '<p>contract</p>',
  bodyText: `${prefix}text`,
  hasLink: false,
  status,
});

/** Post a draft with a new message of its author's. */
const post = async (name: string, attachmentId: string, status: BoardMessageStatus) => {
  const { id } = await BoardMessageRepository.create(messageBy(name, status), attachmentId);

  return id;
};

const messagesOf = (name: string): Promise<number> =>
  countRows('boardMessage', { authorId: idOf(name) });

const wins = (outcomes: boolean[]): number => outcomes.filter(Boolean).length;

beforeAll(async () => {
  for (const name of [
    'ann',
    'bob',
    'cat',
    'dee',
    'eve',
    'fay',
    'gus',
    'hal',
    'ivy',
    'jon',
    'kim',
    'lou',
    'mae',
  ]) {
    const id = await insertRow('user', {
      email: `${prefix}${name}@example.com`,
      username: `${prefix}${name}`,
    });
    userIds.set(name, id);
  }
  // The schema's unique index, which the deploy makes everywhere but here: a
  // first write to a member row that two transactions both make collides on
  // it. Creating it again is a no-op.
  await insertRow('boardMember', { userId: idOf('bob') });
  await insertRow('boardMember', { userId: idOf('mae'), updatedAt: NOW });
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
  const mine = [...userIds.values()];
  await deleteRows('boardAttachment', { authorId: mine });
  await deleteRows('boardMessage', { authorId: mine });
  await deleteRows('boardTopic', { creatorId: mine });
  await deleteRows('boardMember', { userId: mine });
  await deleteRows('user', { id: mine });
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
    // The guard write would then change nothing, and MongoDB would skip it.
    ['whose member row was stamped at that very moment', 'mae'],
  ])('keeps one of two drafts created at once by an author %s', async (_standing, name) => {
    const outcomes = await Promise.all(
      [dataFor(name), dataFor(name)].map((data) => BoardAttachmentRepository.createDraft(data, NOW))
    );

    expect(outcomes.map(({ status }) => status).toSorted()).toEqual(['created', 'taken']);
    await expect(countRows('boardAttachment', { authorId: idOf(name) })).resolves.toBe(1);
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

  it('finds none an archived message carries, which stays hidden when its author is let back', async () => {
    const messageId = await post('lou', await draftFor('lou'), 'APPROVED');
    await BoardArchiveRepository.archiveMessage(messageId, idOf('ann'), NOW);

    await expect(BoardAttachmentRepository.findApprovedByAuthor(idOf('lou'))).resolves.toEqual([]);
  });

  it('stores no message for a draft that was already posted', async () => {
    const draft = await draftFor('hal');
    await post('hal', draft, 'HELD');

    await expect(post('hal', draft, 'HELD')).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(messagesOf('hal')).resolves.toBe(1);
  });

  it('stores no message for another member’s draft', async () => {
    const theirs = await draftFor('ivy');

    await expect(post('hal', theirs, 'HELD')).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(BoardAttachmentRepository.findDraftOf(idOf('ivy'))).resolves.toMatchObject({
      id: theirs,
    });
  });

  it('posts a draft once when its author posts it twice at once', async () => {
    const draft = await draftFor('jon');

    const outcomes = await Promise.allSettled([
      post('jon', draft, 'APPROVED'),
      post('jon', draft, 'APPROVED'),
    ]);

    expect(outcomes.map(({ status }) => status).toSorted()).toEqual(['fulfilled', 'rejected']);
    await expect(messagesOf('jon')).resolves.toBe(1);
  });

  it('removes a draft, and says it did', async () => {
    const draft = await draftFor('kim');

    await expect(BoardAttachmentRepository.removeDraft(draft)).resolves.toBe(true);
    await expect(BoardAttachmentRepository.findById(draft)).resolves.toBeNull();
  });

  it('removes nothing once a message carries the attachment, and says so', async () => {
    const posted = await draftFor('lou');
    await post('lou', posted, 'HELD');

    await expect(BoardAttachmentRepository.removeDraft(posted)).resolves.toBe(false);
    await expect(BoardAttachmentRepository.findById(posted)).resolves.toMatchObject({
      id: posted,
    });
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
