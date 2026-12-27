/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type { CreateBoardAttachmentData } from '@/lib/types/domain/board-attachment';
import { boardAttachmentRecord } from '@/test-utils/board-record-fixtures';
import {
  FAKE_SESSION,
  NO_DOCUMENT,
  fakeModel,
  fakeQuery,
  useFakeModels,
} from '@/test-utils/fake-data-model';

import { boardDraftFilter } from './_internal/board-draft-filter';
import { boardMessageFilter } from './_internal/board-message-filter';
import { BoardAttachmentRepository } from './board-attachment-repository';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/mongoose', () => ({ dataModel: vi.fn(), dataConnection: vi.fn() }));

const ID = 'a'.repeat(24);
const AUTHOR_ID = 'b'.repeat(24);
const MESSAGE_ID = 'c'.repeat(24);
const HELD_MESSAGE_ID = 'd'.repeat(24);
const NOW = new Date('2026-12-19T09:00:00.000Z');
// What a draft is, is the fragment's to say; its contract spec proves the shape.
const DRAFT_OF_AUTHOR = boardDraftFilter.heldBy(AUTHOR_ID);
const DRAFT_WITH_ID = boardDraftFilter.withId(ID);

const data: CreateBoardAttachmentData = {
  authorId: AUTHOR_ID,
  kind: 'VIDEO',
  fileName: 'set.mp4',
  uploadKey: `uploads/${AUTHOR_ID}/11111111-2222`,
  uploadBytes: 2048,
  uploadType: 'video/mp4',
};
const ATTACHMENT = boardAttachmentRecord({ id: ID, ...data });
const STORED = { ...ATTACHMENT, _id: ID };

const attachments = fakeModel();
const members = fakeModel();
const messages = fakeModel();

describe('BoardAttachmentRepository', () => {
  beforeEach(() => {
    useFakeModels({ boardAttachment: attachments, boardMember: members, boardMessage: messages });
  });

  describe('createDraft', () => {
    beforeEach(() => {
      members.updateOne.mockImplementation(() => fakeQuery({ matchedCount: 1 }));
      attachments.create.mockImplementation(async () => [{ toObject: () => STORED }]);
      attachments.countDocuments.mockImplementation(() => fakeQuery(0));
    });

    it('creates the draft of an author who holds none', async () => {
      await expect(BoardAttachmentRepository.createDraft(data, NOW)).resolves.toEqual({
        status: 'created',
        attachment: ATTACHMENT,
      });
      expect(attachments.create.mock.calls).toEqual([[[data], { session: FAKE_SESSION }]]);
    });

    it('creates nothing for an author who already holds a draft', async () => {
      attachments.countDocuments.mockReturnValueOnce(fakeQuery(1));

      await expect(BoardAttachmentRepository.createDraft(data, NOW)).resolves.toEqual({
        status: 'taken',
      });
      expect(attachments.create).not.toHaveBeenCalled();
    });

    it('counts only the author’s drafts: what they posted does not stand in the way', async () => {
      const counting = fakeQuery(0);
      attachments.countDocuments.mockReturnValueOnce(counting);

      await BoardAttachmentRepository.createDraft(data, NOW);

      expect(attachments.countDocuments.mock.calls).toEqual([[DRAFT_OF_AUTHOR]]);
      expect(counting.chain).toEqual([['session', FAKE_SESSION]]);
    });

    it('writes the author’s member row first, so two creates at once run in turn', async () => {
      const claiming = fakeQuery({ matchedCount: 1 });
      members.updateOne.mockReturnValueOnce(claiming);

      await BoardAttachmentRepository.createDraft(data, NOW);

      expect(members.updateOne.mock.calls).toEqual([
        [
          { userId: AUTHOR_ID },
          // Never the stored stamp again: MongoDB would skip that write.
          [{ $set: { updatedAt: { $max: [NOW, { $add: ['$updatedAt', 1] }] } } }],
          { timestamps: false, updatePipeline: true },
        ],
      ]);
      expect(claiming.chain).toEqual([['session', FAKE_SESSION]]);
      expect(members.updateOne.mock.invocationCallOrder[0]).toBeLessThan(
        attachments.countDocuments.mock.invocationCallOrder[0] ?? 0
      );
    });

    it('makes the author’s member row when there is none', async () => {
      const making = fakeQuery({ upsertedCount: 1 });
      members.updateOne.mockReturnValueOnce(fakeQuery({ matchedCount: 0 }));
      members.updateOne.mockReturnValueOnce(making);

      await BoardAttachmentRepository.createDraft(data, NOW);

      // Mongoose writes its own `updatedAt` over a given one unless told not to.
      expect(members.updateOne.mock.calls[1]).toEqual([
        { userId: AUTHOR_ID },
        { $set: { updatedAt: NOW } },
        { upsert: true, timestamps: { updatedAt: false } },
      ]);
      expect(making.chain).toEqual([['session', FAKE_SESSION]]);
    });
  });

  describe('reads', () => {
    it('finds an attachment by id', async () => {
      attachments.findOne.mockReturnValueOnce(fakeQuery(STORED));

      await expect(BoardAttachmentRepository.findById(ID)).resolves.toEqual(ATTACHMENT);
      expect(attachments.findOne.mock.calls).toEqual([[{ _id: ID }]]);
    });

    it('answers null when there is no such attachment', async () => {
      attachments.findOne.mockReturnValueOnce(fakeQuery(null));

      await expect(BoardAttachmentRepository.findById(ID)).resolves.toBeNull();
    });

    it('finds an author’s draft, the newest if a write ever left two', async () => {
      const finding = fakeQuery(STORED);
      attachments.findOne.mockReturnValueOnce(finding);

      await expect(BoardAttachmentRepository.findDraftOf(AUTHOR_ID)).resolves.toEqual(ATTACHMENT);
      expect(attachments.findOne.mock.calls).toEqual([[DRAFT_OF_AUTHOR]]);
      expect(finding.chain).toEqual([['sort', { createdAt: -1 }], ['lean']]);
    });

    it('answers null for an author who holds no draft', async () => {
      attachments.findOne.mockReturnValueOnce(fakeQuery(null));

      await expect(BoardAttachmentRepository.findDraftOf(AUTHOR_ID)).resolves.toBeNull();
    });

    it('finds a draft by id, and nothing once a message carries the attachment', async () => {
      attachments.findOne
        .mockReturnValueOnce(fakeQuery(STORED))
        .mockReturnValueOnce(fakeQuery(null));

      const found = [
        await BoardAttachmentRepository.findDraftById(ID),
        await BoardAttachmentRepository.findDraftById(ID),
      ];

      expect(found).toEqual([ATTACHMENT, null]);
      expect(attachments.findOne.mock.calls).toEqual([[DRAFT_WITH_ID], [DRAFT_WITH_ID]]);
    });

    it('finds the attachments of several messages', async () => {
      attachments.find.mockReturnValueOnce(fakeQuery([STORED]));

      await expect(BoardAttachmentRepository.findByMessageIds([MESSAGE_ID])).resolves.toEqual([
        ATTACHMENT,
      ]);
      expect(attachments.find.mock.calls).toEqual([[{ messageId: { $in: [MESSAGE_ID] } }]]);
    });

    it('asks nothing for no messages', async () => {
      await expect(BoardAttachmentRepository.findByMessageIds([])).resolves.toEqual([]);
      expect(attachments.find).not.toHaveBeenCalled();
    });

    it('finds what an author posted in messages a moderator has not held or removed', async () => {
      attachments.find.mockReturnValueOnce(
        fakeQuery([
          { ...STORED, messageId: MESSAGE_ID },
          { ...STORED, messageId: HELD_MESSAGE_ID },
          STORED,
        ])
      );
      messages.find.mockReturnValueOnce(fakeQuery([{ _id: MESSAGE_ID }]));

      await expect(BoardAttachmentRepository.findApprovedByAuthor(AUTHOR_ID)).resolves.toEqual([
        { ...ATTACHMENT, messageId: MESSAGE_ID },
      ]);
      expect(attachments.find.mock.calls).toEqual([[{ authorId: AUTHOR_ID }]]);
      expect(messages.find.mock.calls).toEqual([
        [
          { _id: { $in: [MESSAGE_ID, HELD_MESSAGE_ID] }, ...boardMessageFilter.publicWithAuthor },
          { _id: 1 },
        ],
      ]);
    });
  });

  describe('remove', () => {
    it('deletes the attachment', async () => {
      attachments.findOne.mockReturnValueOnce(fakeQuery(STORED));
      attachments.find.mockReturnValueOnce(fakeQuery([{ _id: ID }]));
      attachments.deleteMany.mockReturnValueOnce(fakeQuery({ deletedCount: 1 }));

      await expect(BoardAttachmentRepository.remove(ID)).resolves.toBeUndefined();
      expect(attachments.deleteMany.mock.calls).toEqual([[{ _id: { $in: [ID] } }]]);
    });

    it('rejects an attachment that is not stored as not found', async () => {
      attachments.findOne.mockReturnValueOnce(fakeQuery(null, NO_DOCUMENT));

      await expect(BoardAttachmentRepository.remove(ID)).rejects.toMatchObject({
        name: 'DataError',
        code: 'NOT_FOUND',
      });
    });
  });

  describe('removeDraft', () => {
    it('deletes the attachment only while no message carries it', async () => {
      attachments.deleteOne.mockReturnValueOnce(fakeQuery({ deletedCount: 1 }));

      await expect(BoardAttachmentRepository.removeDraft(ID)).resolves.toBe(true);
      expect(attachments.deleteOne.mock.calls).toEqual([[DRAFT_WITH_ID]]);
    });

    it('says it removed nothing when a message carries the attachment', async () => {
      attachments.deleteOne.mockReturnValueOnce(fakeQuery({ deletedCount: 0 }));

      await expect(BoardAttachmentRepository.removeDraft(ID)).resolves.toBe(false);
    });
  });
});
