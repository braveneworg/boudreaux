/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { deleteRows, readRow } from '@/test-utils/contract-db/contract-database';
import { sampleSeeder } from '@/test-utils/contract-db/sample-rows';

import { BoardAttachmentRepository } from './board-attachment-repository';

// Contract: a stored attachment, and each write its re-encode job makes, on a
// real MongoDB. One draft at a time, and the runs and callbacks that race,
// are in `board-attachment.contract.spec.ts`. Runs only under
// `pnpm run test:db`.

const prefix = `__contract:${randomUUID()}:`;
const { seed, removeSeeded } = sampleSeeder(prefix);
const ABSENT = '0'.repeat(24);
const LONG_AGO = new Date('2020-01-01T00:00:00.000Z');
const NOW = new Date('2026-12-19T09:00:00.000Z');
const authors: string[] = [];

const authorOfItsOwn = async (): Promise<string> => {
  const authorId = await seed('user');
  authors.push(authorId);
  return authorId;
};

const STATE = [
  'reencodeStatus',
  'reencodeError',
  'reencodeStartedAt',
  'reencodeJobToken',
  'reencodeProgress',
] as const;

const stateOf = (id: string) => readRow('boardAttachment', id, STATE);

const {
  beginReencodeRun,
  claimReencodeJobToken,
  createDraft,
  findById,
  findByMessageIds,
  findDraftOf,
  markReencodePending,
  recordReencoded,
  recordReencodeFailed,
  remove,
  setReencodeJobToken,
  setReencodeProgress,
} = BoardAttachmentRepository;

afterAll(async () => {
  await deleteRows('boardAttachment', { authorId: authors });
  await deleteRows('boardMember', { userId: authors });
  await removeSeeded();
});

describe('a stored attachment (Docker Mongo contract)', () => {
  it('is answered whole when its draft is created, and by the next read', async () => {
    const data = {
      authorId: await authorOfItsOwn(),
      kind: 'VIDEO',
      fileName: 'clip.mp4',
      uploadKey: `${prefix}clip`,
      uploadBytes: 5_000_000_000,
      uploadType: 'video/mp4',
    } as const;

    const created = await createDraft(data, NOW);
    const draft = await findDraftOf(data.authorId);

    expect(created).toEqual({ status: 'created', attachment: draft });
    expect(draft).toEqual({
      id: expect.stringMatching(/^[0-9a-f]{24}$/),
      ...data,
      messageId: null,
      copyKey: null,
      cardKey: null,
      posterKey: null,
      copyBytes: null,
      width: null,
      height: null,
      durationSeconds: null,
      reencodeStatus: null,
      reencodeError: null,
      reencodeStartedAt: null,
      reencodeJobToken: null,
      reencodeProgress: null,
      discardedAt: null,
      createdAt: expect.any(Date),
    });
  });

  it('stamps its author’s member row with the moment given', async () => {
    const authorId = await authorOfItsOwn();
    const memberId = await seed('boardMember', { userId: authorId, updatedAt: LONG_AGO });

    await createDraft(
      {
        authorId,
        kind: 'AUDIO',
        fileName: 'a.mp3',
        uploadKey: `${prefix}stamped`,
        uploadBytes: 10,
        uploadType: 'audio/mpeg',
      },
      NOW
    );

    expect(await readRow('boardMember', memberId, ['updatedAt'])).toEqual({ updatedAt: NOW });
  });

  it('is the newest of an author’s drafts, should there be two', async () => {
    const authorId = await authorOfItsOwn();
    const draft = { authorId, messageId: undefined };
    const newest = await seed('boardAttachment', { ...draft, createdAt: NOW });
    await seed('boardAttachment', { ...draft, createdAt: LONG_AGO });

    expect((await findDraftOf(authorId))?.id).toBe(newest);
  });

  it('is deleted by its id, and one that is not stored is not found', async () => {
    const id = await seed('boardAttachment');

    expect(await remove(id)).toBeUndefined();

    expect([await findById(id), await findByMessageIds([])]).toEqual([null, []]);
    await expect(remove(id)).rejects.toMatchObject({ name: 'DataError', code: 'NOT_FOUND' });
  });
});

describe('its re-encode job (Docker Mongo contract)', () => {
  it('starts again with nothing left of the run before', async () => {
    const id = await seed('boardAttachment', {
      reencodeStatus: 'failed',
      reencodeError: 'no',
      reencodeStartedAt: LONG_AGO,
      reencodeProgress: { stage: 'encoding' },
      reencodeJobToken: 'kept',
    });

    await markReencodePending(id, NOW);

    expect(await stateOf(id)).toEqual({
      reencodeStatus: 'pending',
      reencodeError: null,
      reencodeStartedAt: NOW,
      reencodeJobToken: 'kept',
      reencodeProgress: null,
    });
  });

  it.each([
    ['one that never ran', {}, true],
    ['one abandoned long ago', { reencodeStatus: 'processing', reencodeStartedAt: LONG_AGO }, true],
    ['one in flight', { reencodeStatus: 'processing', reencodeStartedAt: NOW }, false],
  ])('begins %s: %#', async (_, fields, begun) => {
    const id = await seed('boardAttachment', { ...fields, reencodeError: 'old' });

    expect(await beginReencodeRun(id, NOW)).toBe(begun);

    expect((await stateOf(id)).reencodeError).toBe(begun ? null : 'old');
  });

  it('writes its status and start when it begins', async () => {
    const id = await seed('boardAttachment');

    await beginReencodeRun(id, NOW);

    expect(await stateOf(id)).toMatchObject({
      reencodeStatus: 'processing',
      reencodeStartedAt: NOW,
    });
  });

  it('is claimed once, by its token, while it is processing', async () => {
    const running = await seed('boardAttachment', { reencodeStatus: 'processing' });
    const done = await seed('boardAttachment', { reencodeStatus: 'succeeded' });
    await setReencodeJobToken(running, 'token');
    await setReencodeJobToken(done, 'token');

    expect([
      await claimReencodeJobToken(running, 'other'),
      await claimReencodeJobToken(done, 'token'),
      await claimReencodeJobToken(running, 'token'),
      await claimReencodeJobToken(running, 'token'),
    ]).toEqual([false, false, true, false]);
  });

  it('stores its latest checkpoint as it was given', async () => {
    const id = await seed('boardAttachment');
    const progress = { stage: 'encoding', percent: 12.5, detail: {} };

    await setReencodeProgress(id, progress);

    expect((await findById(id))?.reencodeProgress).toEqual(progress);
  });

  it('stores why it failed', async () => {
    const id = await seed('boardAttachment', { reencodeStatus: 'processing' });

    await recordReencodeFailed(id, 'No audio in it');

    expect(await stateOf(id)).toMatchObject({
      reencodeStatus: 'failed',
      reencodeError: 'No audio in it',
    });
  });

  it('stores what it wrote, and is done', async () => {
    const id = await seed('boardAttachment', { reencodeStatus: 'processing', reencodeError: 'x' });
    const copy = {
      kind: 'VIDEO',
      copyKey: 'copy.mp4',
      cardKey: null,
      posterKey: 'poster.jpg',
      copyBytes: 5_000_000_000,
      width: 1280,
      height: 720,
      durationSeconds: 61,
    } as const;

    await recordReencoded(id, copy);

    expect(await findById(id)).toMatchObject({
      ...copy,
      reencodeStatus: 'succeeded',
      reencodeError: null,
    });
  });

  it.each([
    ['markReencodePending', () => markReencodePending(ABSENT, NOW)],
    ['setReencodeJobToken', () => setReencodeJobToken(ABSENT, 'token')],
    ['setReencodeProgress', () => setReencodeProgress(ABSENT, {})],
    ['recordReencodeFailed', () => recordReencodeFailed(ABSENT, 'no')],
  ])('rejects %s of an attachment that is not stored as not found', async (_, write) => {
    await expect(write()).rejects.toMatchObject({ name: 'DataError', code: 'NOT_FOUND' });
  });
});
