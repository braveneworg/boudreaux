/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import type { CreateBoardMessageData } from '@/lib/types/domain/board-records';
import { boardDraftScene } from '@/test-utils/contract-db/board-draft-scene';
import {
  countRows,
  findRows,
  insertRow,
  readRow,
} from '@/test-utils/contract-db/contract-database';

import { BoardAttachmentRepository } from './board-attachment-repository';
import { BoardMessageRepository } from './board-message-repository';

// Contract: a row marked discarded is no draft to any read or write on a
// real MongoDB (ADR-0034). Only a draft is marked; a marked row is found
// and deleted only by the calls named for it, does not count against its
// author's one draft, and is never claimed by a message. Every case stores
// its own rows. Runs only under `pnpm run test:db`.
//
// Proved on 2026-12-24, on a scratch database. With the "not marked
// discarded" clause taken out of `boardDraftFilter`'s draft, "marks nothing
// twice", "is no draft to any read", "leaves its author free to hold a new
// draft", "is not claimed by a message" and "is not deleted as a draft"
// failed. With the "marked" clause taken out of `discardedWithId`, "a draft
// is not found, and not deleted, as a row marked discarded" failed. All
// pass with both in.

const prefix = `__contract:${randomUUID()}:`;
const AT = new Date('2026-12-24T12:00:00.000Z');
const LATER = new Date('2026-12-24T12:05:00.000Z');
const { seedHolder, seedAttachment, seedTopic, removeScene } = boardDraftScene(prefix, AT);

const IN_FLIGHT = { copyKey: null, reencodeStatus: 'processing', reencodeStartedAt: AT } as const;

/** When each of an author's attachments was marked, if it was. */
const marksOf = async (authorId: string): Promise<Array<Date | null>> =>
  (await findRows('boardAttachment', { authorId }, ['discardedAt'])).map(
    ({ discardedAt }) => discardedAt
  );

/** A member with one attachment that was marked discarded while it re-encoded. */
const seedMarked = async (): Promise<{ authorId: string; markedId: string }> => {
  const { userId: authorId } = await seedHolder();
  const markedId = await seedAttachment(authorId, { ...IN_FLIGHT, discardedAt: AT });

  return { authorId, markedId };
};

afterAll(removeScene);

describe('marking a draft discarded (Docker Mongo contract)', () => {
  it('marks a draft, with the moment given', async () => {
    const { userId: authorId } = await seedHolder();
    const draftId = await seedAttachment(authorId, IN_FLIGHT);

    await expect(BoardAttachmentRepository.markDraftDiscarded(draftId, AT)).resolves.toBe(true);
    await expect(marksOf(authorId)).resolves.toEqual([AT]);
  });

  it('marks nothing a message carries', async () => {
    const { userId: authorId } = await seedHolder();
    const messageId = await insertRow('boardMessage', {
      topicId: await seedTopic(),
      authorId,
      bodyHtml: '<p>contract</p>',
      bodyText: `${prefix}text`,
    });
    const postedId = await seedAttachment(authorId, { messageId });

    await expect(BoardAttachmentRepository.markDraftDiscarded(postedId, AT)).resolves.toBe(false);
    await expect(marksOf(authorId)).resolves.toEqual([null]);
  });

  it('marks nothing twice: the first moment stays', async () => {
    const { authorId, markedId } = await seedMarked();

    await expect(BoardAttachmentRepository.markDraftDiscarded(markedId, LATER)).resolves.toBe(
      false
    );
    await expect(marksOf(authorId)).resolves.toEqual([AT]);
  });
});

describe('a row marked discarded (Docker Mongo contract)', () => {
  it('is no draft to any read, and is found by the read named for it', async () => {
    const { authorId, markedId } = await seedMarked();

    const found = {
      draftOf: await BoardAttachmentRepository.findDraftOf(authorId),
      draftById: await BoardAttachmentRepository.findDraftById(markedId),
      discarded: await BoardAttachmentRepository.findDiscardedById(markedId),
    };

    expect(found).toEqual({
      draftOf: null,
      draftById: null,
      discarded: expect.objectContaining({ id: markedId, discardedAt: AT, messageId: null }),
    });
  });

  it('leaves its author free to hold a new draft', async () => {
    const { authorId } = await seedMarked();

    const created = await BoardAttachmentRepository.createDraft(
      {
        authorId,
        kind: 'AUDIO',
        fileName: 'next.mp3',
        uploadKey: `uploads/${authorId}/${randomUUID()}`,
        uploadBytes: 2048,
        uploadType: 'audio/mpeg',
      },
      AT
    );

    expect(created.status).toBe('created');
    await expect(marksOf(authorId)).resolves.toEqual([AT, null]);
  });

  it('is not claimed by a message, which is then not stored', async () => {
    const { authorId, markedId } = await seedMarked();
    const message: CreateBoardMessageData = {
      topicId: await seedTopic(),
      authorId,
      parentId: null,
      bodyHtml: '<p>contract</p>',
      bodyText: `${prefix}text`,
      hasLink: false,
      status: 'HELD',
    };

    await expect(BoardMessageRepository.create(message, markedId)).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
    await expect(countRows('boardMessage', { authorId })).resolves.toBe(0);
    await expect(readRow('boardAttachment', markedId, ['messageId'])).resolves.toEqual({
      messageId: null,
    });
  });

  it('is not deleted as a draft, and is deleted by the delete named for it', async () => {
    const { authorId, markedId } = await seedMarked();

    const deleted = [
      await BoardAttachmentRepository.removeDraft(markedId),
      await countRows('boardAttachment', { authorId }),
      await BoardAttachmentRepository.removeDiscarded(markedId),
      await countRows('boardAttachment', { authorId }),
    ];

    expect(deleted).toEqual([false, 1, true, 0]);
  });
});

describe('an upload (Docker Mongo contract)', () => {
  it('has an attachment made from it while any row names it, marked discarded or not', async () => {
    const { authorId } = await seedMarked();
    const { userId: draftAuthorId } = await seedHolder();
    await seedAttachment(draftAuthorId);
    const madeFrom = (userId: string) =>
      BoardAttachmentRepository.hasAttachmentMadeFrom(`uploads/${userId}/upload`);

    const made = [
      await madeFrom(authorId),
      await madeFrom(draftAuthorId),
      await BoardAttachmentRepository.hasAttachmentMadeFrom(`uploads/${authorId}/another`),
    ];

    expect(made).toEqual([true, true, false]);
  });
});

describe('a draft (Docker Mongo contract)', () => {
  it('is not found, and not deleted, as a row marked discarded', async () => {
    const { userId: authorId } = await seedHolder();
    const draftId = await seedAttachment(authorId, IN_FLIGHT);

    const asDiscarded = [
      await BoardAttachmentRepository.findDiscardedById(draftId),
      await BoardAttachmentRepository.removeDiscarded(draftId),
      await countRows('boardAttachment', { authorId }),
    ];

    expect(asDiscarded).toEqual([null, false, 1]);
  });
});
