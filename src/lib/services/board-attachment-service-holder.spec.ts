/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { BoardAttachmentRepository } from '@/lib/repositories/board-attachment-repository';
import { attachmentStore } from '@/lib/services/submission-attachment-store';
import { boardAttachmentRecord } from '@/test-utils/board-record-fixtures';

import { BoardAttachmentService } from './board-attachment-service';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/utils/logger', () => ({
  loggers: { board: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() } },
}));
vi.mock('@/lib/repositories/board-attachment-repository', () => ({
  BoardAttachmentRepository: {
    findDraftOf: vi.fn(async () => null),
    removeDraft: vi.fn(async () => true),
  },
}));
vi.mock('@/lib/repositories/user-repository', () => ({ UserRepository: {} }));
vi.mock('@/lib/services/attachment-reencode', () => ({ attachmentsAvailable: vi.fn(() => true) }));
vi.mock('@/lib/services/job-runner/job-runner', () => ({ jobRunner: {} }));
vi.mock('@/lib/services/submission-attachment-store', () => ({
  attachmentStore: { deletePrivate: vi.fn(async () => undefined) },
}));
vi.mock('./board-reencode-job', () => ({ boardReencodeJob: { kind: 'board-reencode' } }));

const USER_ID = 'a'.repeat(24);
const ATTACHMENT_ID = 'c'.repeat(24);
const COPY_KEY = `copies/${USER_ID}/${ATTACHMENT_ID}/copy.mp3`;
const UPLOAD_KEY = `uploads/${USER_ID}/upload`;

const draft = boardAttachmentRecord({
  id: ATTACHMENT_ID,
  authorId: USER_ID,
  copyKey: COPY_KEY,
  uploadKey: UPLOAD_KEY,
  reencodeStatus: 'succeeded',
});

const repository = vi.mocked(BoardAttachmentRepository);
const store = vi.mocked(attachmentStore);

describe('BoardAttachmentService.discardDraftOf', () => {
  it('removes the draft a member holds', async () => {
    repository.findDraftOf.mockResolvedValueOnce(draft);

    await BoardAttachmentService.discardDraftOf(USER_ID);

    expect([repository.findDraftOf.mock.calls, repository.removeDraft.mock.calls]).toEqual([
      [[USER_ID]],
      [[ATTACHMENT_ID]],
    ]);
  });

  it('deletes the copies of the draft it removed, and the file it was uploaded as', async () => {
    repository.findDraftOf.mockResolvedValueOnce(draft);

    await BoardAttachmentService.discardDraftOf(USER_ID);

    expect(store.deletePrivate.mock.calls).toEqual([[[COPY_KEY, UPLOAD_KEY]]]);
  });

  it('deletes no file of a draft that a message claimed first', async () => {
    repository.findDraftOf.mockResolvedValueOnce(draft);
    repository.removeDraft.mockResolvedValueOnce(false);

    await BoardAttachmentService.discardDraftOf(USER_ID);

    expect(store.deletePrivate).not.toHaveBeenCalled();
  });

  it('leaves a draft that is still being processed, whose files are still being written', async () => {
    repository.findDraftOf.mockResolvedValueOnce({
      ...draft,
      copyKey: null,
      reencodeStatus: 'processing',
      reencodeStartedAt: new Date(),
    });

    await BoardAttachmentService.discardDraftOf(USER_ID);

    expect(repository.removeDraft).not.toHaveBeenCalled();
  });

  it('does nothing for a member who holds none', async () => {
    await BoardAttachmentService.discardDraftOf(USER_ID);

    expect(repository.removeDraft).not.toHaveBeenCalled();
  });

  it('never fails what it follows when the draft could not be read', async () => {
    repository.findDraftOf.mockRejectedValueOnce(new Error('down'));

    await expect(BoardAttachmentService.discardDraftOf(USER_ID)).resolves.toBeUndefined();
  });
});
