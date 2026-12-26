/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { BoardPictureRepository } from '@/lib/repositories/board-picture-repository';
import { ReleaseDigitalFormatFileRepository } from '@/lib/repositories/release-digital-format-file-repository';
import { UserRepository } from '@/lib/repositories/user-repository';
import { attachmentsAvailable } from '@/lib/services/attachment-reencode';
import { jobRunner } from '@/lib/services/job-runner/job-runner';
import { attachmentStore } from '@/lib/services/submission-attachment-store';
import { DataError } from '@/lib/types/domain/errors';
import { allowAttachmentUpload } from '@/lib/utils/submission-allowances';
import {
  BOARD_FIXTURE_NOW as NOW,
  BOARD_MEMBER_VIEWER as viewer,
  boardFailureOf,
  boardPictureRecord,
} from '@/test-utils/board-record-fixtures';

import { BoardPictureService } from './board-picture-service';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/utils/logger', () => ({
  loggers: { board: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() } },
}));
vi.mock('@/lib/repositories/board-picture-repository', () => ({
  BoardPictureRepository: {
    create: vi.fn(),
    findById: vi.fn(),
    findByUploadKey: vi.fn(),
    findWaitingOf: vi.fn(),
    removeWaiting: vi.fn(async () => true),
  },
}));
vi.mock('@/lib/repositories/release-digital-format-file-repository', () => ({
  ReleaseDigitalFormatFileRepository: { findPlayableByIds: vi.fn() },
}));
vi.mock('@/lib/repositories/user-repository', () => ({
  UserRepository: { findUploadAgreementVersion: vi.fn(), acceptUploadAgreement: vi.fn() },
}));
vi.mock('@/lib/services/attachment-reencode', () => ({
  attachmentsAvailable: vi.fn(() => true),
  FAKE_REENCODE_DELAY_MS: 0,
}));
vi.mock('@/lib/services/job-runner/job-runner', () => ({
  jobRunner: { trigger: vi.fn(), run: vi.fn() },
}));
vi.mock('@/lib/services/submission-attachment-store', () => ({
  attachmentStore: {
    presignUpload: vi.fn(async () => 'https://upload.example'),
    headUpload: vi.fn(),
    deletePrivate: vi.fn(async () => undefined),
  },
}));
vi.mock('@/lib/utils/submission-allowances', () => ({ allowAttachmentUpload: vi.fn() }));

const JPEG = { contentType: 'image/jpeg', fileSize: 1000, acceptAgreement: true };
const KEY = 'uploads/u1/11111111-2222-3333';
const SONG = 'c'.repeat(24);

const pictures = vi.mocked(BoardPictureRepository);
const users = vi.mocked(UserRepository);
const store = vi.mocked(attachmentStore);

beforeEach(() => {
  vi.mocked(attachmentsAvailable).mockReturnValue(true);
  vi.mocked(allowAttachmentUpload).mockReset().mockResolvedValue(true);
  vi.mocked(jobRunner.trigger)
    .mockReset()
    .mockResolvedValue({ success: true, data: { started: true } } as never);
  users.findUploadAgreementVersion.mockReset().mockResolvedValue(1);
  store.headUpload.mockReset().mockResolvedValue({ bytes: 1000, contentType: 'image/jpeg' });
  pictures.create.mockReset().mockResolvedValue(boardPictureRecord('p1'));
  pictures.findWaitingOf.mockReset().mockResolvedValue([]);
  pictures.findById.mockReset();
  vi.mocked(ReleaseDigitalFormatFileRepository.findPlayableByIds).mockReset().mockResolvedValue([]);
});

describe('BoardPictureService.requestUpload', () => {
  it('answers a member no moderator has let attach', async () => {
    const target = await BoardPictureService.requestUpload(viewer, JPEG, NOW);

    expect(target.uploadUrl).toBe('https://upload.example');
    expect(target.uploadKey).toMatch(/^uploads\/u1\//);
  });

  it('records the agreement of a member who had not accepted it', async () => {
    users.findUploadAgreementVersion.mockResolvedValue(null);

    await BoardPictureService.requestUpload(viewer, JPEG, NOW);

    expect(users.acceptUploadAgreement).toHaveBeenCalledWith('u1', 1, NOW);
  });

  it.each([
    ['a removed member', { ...viewer, isRemoved: true }, JPEG],
    ['a file that is no picture', viewer, { ...JPEG, contentType: 'video/mp4' }],
    ['a picture past the limit', viewer, { ...JPEG, fileSize: 21 * 1024 * 1024 }],
  ])('refuses %s, and counts nothing against their day', async (_who, who, input) => {
    await expect(
      boardFailureOf(BoardPictureService.requestUpload(who, input, NOW))
    ).resolves.toMatchObject({ code: 'INVALID_INPUT' });
    expect(allowAttachmentUpload).not.toHaveBeenCalled();
  });

  it('refuses a member who has not accepted the agreement', async () => {
    users.findUploadAgreementVersion.mockResolvedValue(null);

    await expect(
      boardFailureOf(
        BoardPictureService.requestUpload(viewer, { ...JPEG, acceptAgreement: false }, NOW)
      )
    ).resolves.toMatchObject({ message: 'Accept the upload agreement to attach a file.' });
  });

  it('refuses a member past the day’s uploads', async () => {
    vi.mocked(allowAttachmentUpload).mockResolvedValue(false);

    await expect(
      boardFailureOf(BoardPictureService.requestUpload(viewer, JPEG, NOW))
    ).resolves.toMatchObject({ code: 'LIMIT_EXCEEDED' });
  });
});

describe('BoardPictureService.confirmUpload', () => {
  it('stores the picture as the store holds it and starts its re-encode', async () => {
    await expect(BoardPictureService.confirmUpload(viewer, KEY)).resolves.toEqual({
      pictureId: 'p1',
      reencodeStarted: true,
    });
    expect(pictures.create).toHaveBeenCalledWith({
      authorId: 'u1',
      uploadKey: KEY,
      uploadBytes: 1000,
      uploadType: 'image/jpeg',
    });
  });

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
    ['someone else’s upload', 'uploads/u2/x', { bytes: 1, contentType: 'image/png' }],
    ['an upload that never arrived', KEY, null],
    ['an upload that is no picture', KEY, { bytes: 1, contentType: 'text/html' }],
  ])('refuses %s', async (_what, key, upload) => {
    store.headUpload.mockResolvedValue(upload);

    await expect(
      boardFailureOf(BoardPictureService.confirmUpload(viewer, key))
    ).resolves.toMatchObject({ code: 'INVALID_INPUT' });
    expect(pictures.create).not.toHaveBeenCalled();
  });

  it('clears the oldest pictures past the number kept, but none still being written', async () => {
    const waiting = Array.from({ length: 14 }, (_, index) => boardPictureRecord(`p${index}`));
    pictures.findWaitingOf.mockResolvedValue([
      ...waiting.slice(0, 13),
      boardPictureRecord('p13', { reencodeStatus: 'processing', reencodeStartedAt: new Date() }),
    ]);

    await BoardPictureService.confirmUpload(viewer, KEY);

    expect(pictures.removeWaiting.mock.calls).toEqual([['p12']]);
    expect(store.deletePrivate.mock.calls).toEqual([
      [['copies/u1/p12/copy.jpg', 'copies/u1/p12/card.webp', 'uploads/u1/p12']],
    ]);
  });
});

describe('BoardPictureService.uploadState', () => {
  it('says where the member’s own picture stands', async () => {
    pictures.findById.mockResolvedValue(boardPictureRecord('p1'));

    await expect(BoardPictureService.uploadState(viewer, 'p1')).resolves.toEqual({
      id: 'p1',
      state: 'ready',
      error: null,
    });
  });

  it.each([
    ['someone else’s picture', boardPictureRecord('p1', { authorId: 'u2' })],
    ['a picture that was posted', boardPictureRecord('p1', { messageId: 'm1' })],
    ['no picture', null],
  ])('answers nothing for %s', async (_what, found) => {
    pictures.findById.mockResolvedValue(found);

    await expect(BoardPictureService.uploadState(viewer, 'p1')).resolves.toBeNull();
  });
});

describe('BoardPictureService.postable', () => {
  const ref = (pictureId: string, songFileId: string | null = null) => ({
    pictureId,
    alt: 'The van',
    songFileId,
  });

  it('answers each picture with what the message says it shows', async () => {
    pictures.findWaitingOf.mockResolvedValue([boardPictureRecord('p1'), boardPictureRecord('p2')]);

    const found = await BoardPictureService.postable(viewer, [ref('p2')]);

    expect(found).toEqual([boardPictureRecord('p2', { alt: 'The van' })]);
  });

  it('reads nothing for a message with no pictures', async () => {
    await expect(BoardPictureService.postable(viewer, [])).resolves.toEqual([]);
    expect(pictures.findWaitingOf).not.toHaveBeenCalled();
  });

  it.each([
    ['a picture that is not waiting', [ref('p9')], /no longer waiting/],
    ['a picture still processing', [ref('p2')], /finished processing/],
    ['a picture whose re-encode failed', [ref('p3')], /no longer waiting/],
    [
      'more pictures than a message holds',
      Array.from({ length: 5 }, () => ref('p1')),
      /4 pictures/,
    ],
    ['a song nobody may play', [ref('p1', SONG)], /can’t be played/],
  ])('refuses %s', async (_what, refs, words) => {
    pictures.findWaitingOf.mockResolvedValue([
      boardPictureRecord('p1'),
      boardPictureRecord('p2', { reencodeStatus: 'processing', reencodeStartedAt: new Date() }),
      boardPictureRecord('p3', { reencodeStatus: 'failed', copyKey: null }),
    ]);

    const { message } = await boardFailureOf(BoardPictureService.postable(viewer, refs));

    expect(message).toMatch(words);
  });
});
