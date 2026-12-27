/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import type { BoardMessageStatus } from '@/lib/constants/board';
import type { BoardPictureRef } from '@/lib/types/domain/board-picture';
import type { BoardMessageWithAuthorRecord } from '@/lib/types/domain/board-records';
import { countRows, deleteRows, findRows } from '@/test-utils/contract-db/contract-database';
import { sampleSeeder } from '@/test-utils/contract-db/sample-rows';

import { BoardArchiveRepository } from './board-archive-repository';
import { BoardMessageRepository } from './board-message-repository';
import { BoardPictureRepository } from './board-picture-repository';

// Contract: a picture is posted once, with its message or not at all, and by
// nobody but its author; and one a message holds is never deleted as if it
// were waiting. Runs only under `pnpm run test:db`.

const prefix = `__contract:${randomUUID()}:`;
const { seed, removeSeeded } = sampleSeeder(prefix);
const authorIds: string[] = [];
let topicId = '';

const newAuthor = async (): Promise<string> => {
  const id = await seed('user', { username: `${prefix}${randomUUID()}` });
  authorIds.push(id);

  return id;
};

const upload = async (authorId: string): Promise<string> => {
  const { id } = await BoardPictureRepository.create({
    authorId,
    uploadKey: `uploads/${authorId}/${randomUUID()}`,
    uploadBytes: 2048,
    uploadType: 'image/jpeg',
  });

  return id;
};

const refTo = (pictureId: string, over: Partial<BoardPictureRef> = {}): BoardPictureRef => ({
  pictureId,
  alt: '',
  songFileId: null,
  ...over,
});

const post = (
  authorId: string,
  pictures: BoardPictureRef[],
  status: BoardMessageStatus = 'HELD'
): Promise<BoardMessageWithAuthorRecord> =>
  BoardMessageRepository.create(
    { topicId, authorId, parentId: null, bodyHtml: '', bodyText: '', hasLink: false, status },
    null,
    pictures
  );

beforeAll(async () => {
  topicId = await seed('boardTopic', { creatorId: await newAuthor() });
});

afterAll(async () => {
  await deleteRows('boardPicture', { authorId: authorIds });
  await deleteRows('boardMessage', { authorId: authorIds });
  await deleteRows('boardMember', { userId: authorIds });
  await removeSeeded();
});

describe('BoardMessageRepository.create, pictures', () => {
  it('posts each picture with what it shows and plays', async () => {
    const authorId = await newAuthor();
    const [one, two] = [await upload(authorId), await upload(authorId)];
    const songFileId = 'c'.repeat(24);

    const { id } = await post(authorId, [refTo(one, { alt: 'The van', songFileId }), refTo(two)]);

    const rows = await findRows('boardPicture', { authorId }, [
      'id',
      'messageId',
      'alt',
      'songFileId',
    ]);
    expect(rows).toHaveLength(2);
    expect(rows).toEqual(
      expect.arrayContaining([
        { id: one, messageId: id, alt: 'The van', songFileId },
        { id: two, messageId: id, alt: '', songFileId: null },
      ])
    );
    await expect(BoardPictureRepository.findWaitingOf(authorId)).resolves.toEqual([]);
  });

  it('stores nothing when one of the pictures is someone else’s', async () => {
    const [ann, bob] = [await newAuthor(), await newAuthor()];
    const [mine, theirs] = [await upload(ann), await upload(bob)];

    await expect(post(ann, [refTo(mine), refTo(theirs)])).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });

    await expect(countRows('boardMessage', { authorId: ann })).resolves.toBe(0);
    await expect(BoardPictureRepository.findWaitingOf(ann)).resolves.toHaveLength(1);
    await expect(BoardPictureRepository.findWaitingOf(bob)).resolves.toHaveLength(1);
  });

  it('posts a picture once when two messages take it at once', async () => {
    const authorId = await newAuthor();
    const picture = await upload(authorId);

    const outcomes = await Promise.allSettled([
      post(authorId, [refTo(picture)]),
      post(authorId, [refTo(picture)]),
    ]);

    expect(outcomes.filter(({ status }) => status === 'fulfilled')).toHaveLength(1);
    await expect(countRows('boardMessage', { authorId })).resolves.toBe(1);
  });
});

describe('BoardPictureRepository', () => {
  it('makes one picture of one upload', async () => {
    const authorId = await newAuthor();
    const data = {
      authorId,
      uploadKey: `uploads/${authorId}/${randomUUID()}`,
      uploadBytes: 1,
      uploadType: 'image/png',
    };
    const { id } = await BoardPictureRepository.create(data);

    await expect(BoardPictureRepository.findByUploadKey(data.uploadKey)).resolves.toMatchObject({
      id,
      messageId: null,
      alt: '',
    });
  });

  it('deletes a waiting picture, and never one a message holds', async () => {
    const authorId = await newAuthor();
    const [waiting, posted] = [await upload(authorId), await upload(authorId)];
    await post(authorId, [refTo(posted)]);

    await expect(BoardPictureRepository.removeWaiting(waiting)).resolves.toBe(true);
    await expect(BoardPictureRepository.removeWaiting(posted)).resolves.toBe(false);
    await expect(countRows('boardPicture', { authorId })).resolves.toBe(1);
  });

  it('finds what an author posted in approved messages, and nothing held or waiting', async () => {
    const authorId = await newAuthor();
    const [approved, held] = [await upload(authorId), await upload(authorId)];
    await upload(authorId);
    await post(authorId, [refTo(approved)], 'APPROVED');
    await post(authorId, [refTo(held)]);

    const found = await BoardPictureRepository.findApprovedByAuthor(authorId);

    expect(found.map(({ id }) => id)).toEqual([approved]);
  });

  it('finds none an archived message holds, which stays hidden when its author is let back', async () => {
    const authorId = await newAuthor();
    const { id } = await post(authorId, [refTo(await upload(authorId))], 'APPROVED');
    await BoardArchiveRepository.archiveMessage(id, authorId, new Date());

    await expect(BoardPictureRepository.findApprovedByAuthor(authorId)).resolves.toEqual([]);
  });

  it('lists what waits newest first, and finds pictures by their messages', async () => {
    const authorId = await newAuthor();
    const [older, newer] = [await upload(authorId), await upload(authorId)];

    const waiting = await BoardPictureRepository.findWaitingOf(authorId);
    expect(waiting.map(({ id }) => id)).toEqual([newer, older]);

    const { id } = await post(authorId, [refTo(older)]);
    const posted = await BoardPictureRepository.findByMessageIds([id]);
    expect(posted.map((picture) => picture.id)).toEqual([older]);
  });
});
