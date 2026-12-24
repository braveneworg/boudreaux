/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { UPLOAD_AGREEMENT_VERSION } from '@/lib/constants/board-attachments';
import { BoardAttachmentRepository } from '@/lib/repositories/board-attachment-repository';
import { UserRepository } from '@/lib/repositories/user-repository';
import { attachmentsAvailable } from '@/lib/services/attachment-reencode';
import { attachmentStore } from '@/lib/services/submission-attachment-store';
import type { BoardViewer } from '@/lib/types/domain/board';
import {
  BOARD_MEMBER_VIEWER,
  boardAttachmentRecord,
  boardFailureOf,
} from '@/test-utils/board-record-fixtures';

import { BoardAttachmentService } from './board-attachment-service';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/utils/logger', () => ({
  loggers: { board: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() } },
}));
// The day's allowance is in `board-attachment-service-allowance.spec.ts`.
vi.mock('@/lib/utils/submission-allowances', () => ({
  allowAttachmentUpload: vi.fn(async () => true),
}));
vi.mock('@/lib/repositories/board-attachment-repository', () => ({
  BoardAttachmentRepository: { createDraft: vi.fn(), findDraftOf: vi.fn(async () => null) },
}));
vi.mock('@/lib/repositories/user-repository', () => ({
  UserRepository: { findUploadAgreementVersion: vi.fn(), acceptUploadAgreement: vi.fn() },
}));
vi.mock('@/lib/services/attachment-reencode', () => ({ attachmentsAvailable: vi.fn(() => true) }));
vi.mock('@/lib/services/job-runner/job-runner', () => ({ jobRunner: { trigger: vi.fn() } }));
vi.mock('@/lib/services/submission-attachment-store', () => ({
  attachmentStore: {
    presignUpload: vi.fn(async () => 'https://signed.example/put'),
    headUpload: vi.fn(),
    deletePrivate: vi.fn(async () => undefined),
  },
}));
vi.mock('./board-reencode-job', () => ({ boardReencodeJob: { kind: 'board-reencode' } }));

const USER_ID = 'a'.repeat(24);
const NOW = new Date('2026-12-19T09:00:00.000Z');
const MEGABYTE = 1024 * 1024;

const MEMBER: BoardViewer = { ...BOARD_MEMBER_VIEWER, id: USER_ID, attaches: 'held' };
const audio = { contentType: 'audio/mpeg', fileSize: 2048, acceptAgreement: false };

const repository = vi.mocked(BoardAttachmentRepository);
const users = vi.mocked(UserRepository);
const store = vi.mocked(attachmentStore);

/** Stand in for a member who accepted the agreement at this version. */
const agreedAt = (version: number | null): void => {
  users.findUploadAgreementVersion.mockResolvedValueOnce(version);
};

describe('BoardAttachmentService.requestUpload', () => {
  it('answers somewhere to upload the file, under the member’s own prefix', async () => {
    agreedAt(UPLOAD_AGREEMENT_VERSION);

    await expect(BoardAttachmentService.requestUpload(MEMBER, audio, NOW)).resolves.toEqual({
      uploadUrl: 'https://signed.example/put',
      uploadKey: expect.stringMatching(/^uploads\/a{24}\/[a-f0-9-]{36}$/),
    });
  });

  it('signs the declared length and the type without its parameters', async () => {
    agreedAt(UPLOAD_AGREEMENT_VERSION);

    await BoardAttachmentService.requestUpload(
      MEMBER,
      { ...audio, contentType: 'audio/mpeg; charset=binary' },
      NOW
    );

    expect(store.presignUpload.mock.calls).toEqual([
      [{ key: expect.any(String), contentType: 'audio/mpeg', contentLength: 2048 }],
    ]);
  });

  it.each([
    ['a member no moderator has let attach', { attaches: 'never' as const }],
    ['a member removed from the board', { isRemoved: true }],
    ['a member with no username', { username: null }],
  ])('refuses %s, and signs nothing', async (_who, over) => {
    const failure = await boardFailureOf(
      BoardAttachmentService.requestUpload({ ...MEMBER, ...over }, audio, NOW)
    );

    expect([failure.code, store.presignUpload.mock.calls]).toEqual(['INVALID_INPUT', []]);
  });

  it('tells a member no moderator has let attach what is missing', async () => {
    await expect(
      boardFailureOf(BoardAttachmentService.requestUpload(BOARD_MEMBER_VIEWER, audio, NOW))
    ).resolves.toEqual({
      code: 'INVALID_INPUT',
      message: 'A moderator has to let you attach video and audio first.',
    });
  });

  it('refuses everyone while attaching is not set up', async () => {
    vi.mocked(attachmentsAvailable).mockReturnValueOnce(false);

    await expect(
      boardFailureOf(BoardAttachmentService.requestUpload(MEMBER, audio, NOW))
    ).resolves.toEqual({ code: 'INVALID_INPUT', message: 'Attaching is not set up yet.' });
  });

  it.each(['image/jpeg', 'application/pdf'])(
    'refuses a %s file: a message carries video or audio',
    async (contentType) => {
      await expect(
        boardFailureOf(BoardAttachmentService.requestUpload(MEMBER, { ...audio, contentType }, NOW))
      ).resolves.toEqual({
        code: 'INVALID_INPUT',
        message: 'That kind of file is not accepted. Attach a video or an audio file.',
      });
    }
  );

  it.each([
    ['audio/mpeg', 50, 'An audio file can be up to 50 MB.'],
    ['video/mp4', 500, 'A video can be up to 500 MB.'],
  ])('refuses a %s file past %i MB', async (contentType, megabytes, message) => {
    const tooBig = { ...audio, contentType, fileSize: megabytes * MEGABYTE + 1 };

    await expect(
      boardFailureOf(BoardAttachmentService.requestUpload(MEMBER, tooBig, NOW))
    ).resolves.toEqual({ code: 'INVALID_INPUT', message });
  });

  it('refuses a member who already holds a draft', async () => {
    repository.findDraftOf.mockResolvedValueOnce(boardAttachmentRecord());

    await expect(
      boardFailureOf(BoardAttachmentService.requestUpload(MEMBER, audio, NOW))
    ).resolves.toEqual({
      code: 'INVALID_INPUT',
      message: 'You already have an attachment waiting. Post it or remove it first.',
    });
  });

  it.each([null, UPLOAD_AGREEMENT_VERSION - 1])(
    'refuses a member whose accepted agreement is %s and who does not accept it now',
    async (version) => {
      agreedAt(version);

      await expect(
        boardFailureOf(BoardAttachmentService.requestUpload(MEMBER, audio, NOW))
      ).resolves.toEqual({
        code: 'INVALID_INPUT',
        message: 'Accept the upload agreement to attach a file.',
      });
    }
  );

  it('records the agreement a member accepts with the upload', async () => {
    agreedAt(null);

    await BoardAttachmentService.requestUpload(MEMBER, { ...audio, acceptAgreement: true }, NOW);

    expect(users.acceptUploadAgreement.mock.calls).toEqual([
      [USER_ID, UPLOAD_AGREEMENT_VERSION, NOW],
    ]);
  });

  it('records nothing for a member who had already accepted it', async () => {
    agreedAt(UPLOAD_AGREEMENT_VERSION);

    await BoardAttachmentService.requestUpload(MEMBER, { ...audio, acceptAgreement: true }, NOW);

    expect(users.acceptUploadAgreement).not.toHaveBeenCalled();
  });
});
