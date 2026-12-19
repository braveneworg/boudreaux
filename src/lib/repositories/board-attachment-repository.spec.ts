/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { prisma } from '@/lib/prisma';
import type { CreateBoardAttachmentData } from '@/lib/types/domain/board-attachment';

import { isUnset } from './_internal/where-kit';
import { BoardAttachmentRepository } from './board-attachment-repository';

vi.mock('server-only', () => ({}));

vi.mock('@/lib/prisma', () => {
  const boardAttachment = {
    create: vi.fn(),
    count: vi.fn(),
    findUnique: vi.fn(),
    findFirst: vi.fn(),
    findMany: vi.fn(),
    update: vi.fn(),
    updateMany: vi.fn(),
    delete: vi.fn(),
    deleteMany: vi.fn(),
  };
  const boardMember = { upsert: vi.fn() };
  const models = { boardAttachment, boardMember };
  return {
    prisma: {
      ...models,
      $transaction: vi.fn(async (fn: (tx: typeof models) => Promise<unknown>) => fn(models)),
    },
  };
});

const ID = 'a'.repeat(24);
const AUTHOR_ID = 'b'.repeat(24);
const MESSAGE_ID = 'c'.repeat(24);
const NOW = new Date('2026-12-19T09:00:00.000Z');
const DRAFT_OF_AUTHOR = { authorId: AUTHOR_ID, AND: [isUnset('messageId')] };

const data: CreateBoardAttachmentData = {
  authorId: AUTHOR_ID,
  kind: 'VIDEO',
  fileName: 'set.mp4',
  uploadKey: `uploads/${AUTHOR_ID}/11111111-2222`,
  uploadBytes: 2048,
  uploadType: 'video/mp4',
};
const stored = { id: ID, ...data };
const attachment = vi.mocked(prisma.boardAttachment);

describe('BoardAttachmentRepository', () => {
  describe('createDraft', () => {
    it('creates the draft of an author who holds none', async () => {
      attachment.count.mockResolvedValueOnce(0);
      attachment.create.mockResolvedValueOnce(stored as never);

      await expect(BoardAttachmentRepository.createDraft(data, NOW)).resolves.toEqual({
        status: 'created',
        attachment: stored,
      });
      expect(attachment.create.mock.calls).toEqual([[{ data }]]);
    });

    it('creates nothing for an author who already holds a draft', async () => {
      attachment.count.mockResolvedValueOnce(1);

      await expect(BoardAttachmentRepository.createDraft(data, NOW)).resolves.toEqual({
        status: 'taken',
      });
      expect(attachment.create).not.toHaveBeenCalled();
    });

    it('counts only the author’s drafts: what they posted does not stand in the way', async () => {
      attachment.count.mockResolvedValueOnce(0);

      await BoardAttachmentRepository.createDraft(data, NOW);

      expect(attachment.count.mock.calls).toEqual([[{ where: DRAFT_OF_AUTHOR }]]);
    });

    it('writes the author’s member row first, so two creates at once run in turn', async () => {
      attachment.count.mockResolvedValueOnce(0);

      await BoardAttachmentRepository.createDraft(data, NOW);

      expect(vi.mocked(prisma.boardMember.upsert).mock.calls).toEqual([
        [
          {
            where: { userId: AUTHOR_ID },
            create: { userId: AUTHOR_ID },
            update: { updatedAt: NOW },
          },
        ],
      ]);
    });
  });

  describe('reads', () => {
    it('finds an attachment by id', async () => {
      attachment.findUnique.mockResolvedValueOnce(stored as never);

      await expect(BoardAttachmentRepository.findById(ID)).resolves.toBe(stored);
      expect(attachment.findUnique.mock.calls).toEqual([[{ where: { id: ID } }]]);
    });

    it('finds an author’s draft, the newest if a write ever left two', async () => {
      attachment.findFirst.mockResolvedValueOnce(null);

      await expect(BoardAttachmentRepository.findDraftOf(AUTHOR_ID)).resolves.toBeNull();
      expect(attachment.findFirst.mock.calls).toEqual([
        [{ where: DRAFT_OF_AUTHOR, orderBy: { createdAt: 'desc' } }],
      ]);
    });

    it('finds the attachments of several messages', async () => {
      attachment.findMany.mockResolvedValueOnce([stored] as never);

      await expect(BoardAttachmentRepository.findByMessageIds([MESSAGE_ID])).resolves.toEqual([
        stored,
      ]);
      expect(attachment.findMany.mock.calls).toEqual([
        [{ where: { messageId: { in: [MESSAGE_ID] } } }],
      ]);
    });

    it('asks nothing for no messages', async () => {
      await expect(BoardAttachmentRepository.findByMessageIds([])).resolves.toEqual([]);
      expect(attachment.findMany).not.toHaveBeenCalled();
    });

    it('finds what an author posted in messages a moderator has not held or removed', async () => {
      attachment.findMany.mockResolvedValueOnce([]);

      await BoardAttachmentRepository.findApprovedByAuthor(AUTHOR_ID);

      expect(attachment.findMany.mock.calls).toEqual([
        [{ where: { authorId: AUTHOR_ID, message: { is: { status: 'APPROVED' } } } }],
      ]);
    });
  });

  describe('remove', () => {
    it('deletes the attachment', async () => {
      await BoardAttachmentRepository.remove(ID);

      expect(attachment.delete.mock.calls).toEqual([[{ where: { id: ID } }]]);
    });
  });

  describe('removeDraft', () => {
    it('deletes the attachment only while no message carries it', async () => {
      attachment.deleteMany.mockResolvedValueOnce({ count: 1 });

      await expect(BoardAttachmentRepository.removeDraft(ID)).resolves.toBe(true);
      expect(attachment.deleteMany.mock.calls).toEqual([
        [{ where: { id: ID, AND: [isUnset('messageId')] } }],
      ]);
    });

    it('says it removed nothing when a message carries the attachment', async () => {
      attachment.deleteMany.mockResolvedValueOnce({ count: 0 });

      await expect(BoardAttachmentRepository.removeDraft(ID)).resolves.toBe(false);
    });
  });
});
