/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { BoardPictureRepository } from '@/lib/repositories/board-picture-repository';
import { jobRunner } from '@/lib/services/job-runner/job-runner';
import { attachmentStore } from '@/lib/services/submission-attachment-store';
import { DataError } from '@/lib/types/domain/errors';
import {
  BOARD_MEMBER_VIEWER as viewer,
  boardFailureOf,
  boardPictureRecord,
} from '@/test-utils/board-record-fixtures';

import { BoardPictureService } from './board-picture-service';

// A confirm that is not the first for its upload, or that finds something
// else changed. The first one is in `board-picture-service.spec.ts`.

vi.mock('server-only', () => ({}));
vi.mock('@/lib/utils/logger', () => ({
  loggers: { board: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() } },
}));
vi.mock('@/lib/repositories/board-picture-repository', () => ({
  BoardPictureRepository: {
    create: vi.fn(),
    findByUploadKey: vi.fn(),
    findWaitingOf: vi.fn(),
    removeWaiting: vi.fn(),
  },
}));
vi.mock('@/lib/repositories/release-digital-format-file-repository', () => ({
  ReleaseDigitalFormatFileRepository: {},
}));
vi.mock('@/lib/repositories/user-repository', () => ({ UserRepository: {} }));
vi.mock('@/lib/services/attachment-reencode', () => ({
  attachmentsAvailable: () => true,
  FAKE_REENCODE_DELAY_MS: 0,
}));
vi.mock('@/lib/services/job-runner/job-runner', () => ({
  jobRunner: { trigger: vi.fn(), run: vi.fn() },
}));
vi.mock('@/lib/services/submission-attachment-store', () => ({
  attachmentStore: {
    headUpload: vi.fn(async () => ({ bytes: 1000, contentType: 'image/jpeg' })),
    deletePrivate: vi.fn(),
  },
}));
vi.mock('@/lib/utils/submission-allowances', () => ({ allowAttachmentUpload: vi.fn() }));

const KEY = 'uploads/u1/11111111-2222-3333';
const pictures = vi.mocked(BoardPictureRepository);

describe('BoardPictureService.confirmUpload, again or meanwhile', () => {
  it('answers the same picture to a confirm sent twice, and starts nothing', async () => {
    pictures.create.mockRejectedValueOnce(new DataError('DUPLICATE', 'taken'));
    pictures.findByUploadKey.mockResolvedValueOnce(boardPictureRecord('p7'));

    await expect(BoardPictureService.confirmUpload(viewer, KEY)).resolves.toEqual({
      pictureId: 'p7',
      reencodeStarted: false,
    });
    expect(jobRunner.trigger).not.toHaveBeenCalled();
  });

  it.each([
    ['in a message already', boardPictureRecord('p7', { messageId: 'm1' })],
    ['gone since', null],
  ])('refuses a confirm sent again for a picture that is %s', async (_where, made) => {
    pictures.create.mockRejectedValueOnce(new DataError('DUPLICATE', 'taken'));
    pictures.findByUploadKey.mockResolvedValueOnce(made);

    await expect(
      boardFailureOf(BoardPictureService.confirmUpload(viewer, KEY))
    ).resolves.toMatchObject({ code: 'INVALID_INPUT' });
    expect(jobRunner.trigger).not.toHaveBeenCalled();
  });

  it('passes on a failure to store the picture that is no duplicate', async () => {
    const failure = new DataError('UNKNOWN', 'down');
    pictures.create.mockRejectedValueOnce(failure);

    await expect(BoardPictureService.confirmUpload(viewer, KEY)).rejects.toBe(failure);
  });

  it('keeps the files of an old picture that a message claimed meanwhile', async () => {
    pictures.create.mockResolvedValueOnce(boardPictureRecord('p1'));
    pictures.findWaitingOf.mockResolvedValueOnce(
      Array.from({ length: 13 }, (_, index) => boardPictureRecord(`p${index}`))
    );
    pictures.removeWaiting.mockResolvedValueOnce(false);
    vi.mocked(jobRunner.trigger).mockResolvedValueOnce({ success: false } as never);

    await expect(BoardPictureService.confirmUpload(viewer, KEY)).resolves.toEqual({
      pictureId: 'p1',
      reencodeStarted: false,
    });
    expect(pictures.removeWaiting.mock.calls).toEqual([['p12']]);
    expect(attachmentStore.deletePrivate).not.toHaveBeenCalled();
  });
});
