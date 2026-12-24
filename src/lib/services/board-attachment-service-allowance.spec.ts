/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { UPLOAD_AGREEMENT_VERSION } from '@/lib/constants/board-attachments';
import { BoardAttachmentRepository } from '@/lib/repositories/board-attachment-repository';
import { UserRepository } from '@/lib/repositories/user-repository';
import { attachmentsAvailable } from '@/lib/services/attachment-reencode';
import { attachmentStore } from '@/lib/services/submission-attachment-store';
import type { BoardViewer } from '@/lib/types/domain/board';
import { allowAttachmentUpload } from '@/lib/utils/submission-allowances';
import {
  BOARD_MEMBER_VIEWER,
  boardAttachmentRecord,
  boardFailureOf,
} from '@/test-utils/board-record-fixtures';

import { BoardAttachmentService } from './board-attachment-service';

// The day's allowance of uploads: every upload runs a re-encode, so each
// upload address issued is counted against the member's day, and a request
// that is refused costs nothing.

vi.mock('server-only', () => ({}));
vi.mock('@/lib/utils/submission-allowances', () => ({
  allowAttachmentUpload: vi.fn(async () => true),
}));
vi.mock('@/lib/repositories/board-attachment-repository', () => ({
  BoardAttachmentRepository: { findDraftOf: vi.fn(async () => null) },
}));
vi.mock('@/lib/repositories/user-repository', () => ({
  UserRepository: {
    findUploadAgreementVersion: vi.fn(async () => 1),
    acceptUploadAgreement: vi.fn(),
  },
}));
vi.mock('@/lib/services/attachment-reencode', () => ({ attachmentsAvailable: vi.fn(() => true) }));
vi.mock('@/lib/services/job-runner/job-runner', () => ({ jobRunner: {} }));
vi.mock('@/lib/services/submission-attachment-store', () => ({
  attachmentStore: { presignUpload: vi.fn(async () => 'https://signed.example/put') },
}));
vi.mock('./board-reencode-job', () => ({ boardReencodeJob: { kind: 'board-reencode' } }));

const USER_ID = 'a'.repeat(24);
const NOW = new Date('2026-12-19T09:00:00.000Z');

const MEMBER: BoardViewer = { ...BOARD_MEMBER_VIEWER, id: USER_ID, attaches: 'held' };
const audio = { contentType: 'audio/mpeg', fileSize: 2048, acceptAgreement: false };

const allowance = vi.mocked(allowAttachmentUpload);
const users = vi.mocked(UserRepository);
const presignUpload = vi.mocked(attachmentStore.presignUpload);

/** The order a mock was first called in, to compare with another's. */
const calledAt = (mock: { mock: { invocationCallOrder: number[] } }): number =>
  mock.mock.invocationCallOrder[0] ?? Number.NaN;

describe('BoardAttachmentService.requestUpload, and the day’s allowance', () => {
  it('counts each upload address it issues against the member’s day', async () => {
    await BoardAttachmentService.requestUpload(MEMBER, audio, NOW);

    expect([allowance.mock.calls, presignUpload.mock.calls.length]).toEqual([[[USER_ID]], 1]);
  });

  it('counts it once nothing else can refuse the request, and before anything is written', async () => {
    users.findUploadAgreementVersion.mockResolvedValueOnce(null);

    await BoardAttachmentService.requestUpload(MEMBER, { ...audio, acceptAgreement: true }, NOW);

    expect([
      calledAt(users.findUploadAgreementVersion) < calledAt(allowance),
      calledAt(allowance) < calledAt(users.acceptUploadAgreement),
      calledAt(allowance) < calledAt(presignUpload),
    ]).toEqual([true, true, true]);
  });

  it.each([
    ['a member who may not attach', { viewer: { ...MEMBER, attaches: 'never' as const } }],
    [
      'attaching that is not set up',
      { arrange: () => vi.mocked(attachmentsAvailable).mockReturnValueOnce(false) },
    ],
    ['a file that is no video or audio', { input: { ...audio, contentType: 'image/jpeg' } }],
    ['a file past the size limit', { input: { ...audio, fileSize: 51 * 1024 * 1024 } }],
    [
      'a member who already holds a draft',
      {
        arrange: () =>
          vi
            .mocked(BoardAttachmentRepository.findDraftOf)
            .mockResolvedValueOnce(boardAttachmentRecord()),
      },
    ],
    [
      'an upload agreement not accepted',
      { arrange: () => users.findUploadAgreementVersion.mockResolvedValueOnce(null) },
    ],
  ])('costs nothing when the request is refused for %s', async (_why, row) => {
    const {
      viewer = MEMBER,
      input = audio,
      arrange,
    }: {
      viewer?: BoardViewer;
      input?: typeof audio;
      arrange?: () => unknown;
    } = row;
    arrange?.();

    const failure = await boardFailureOf(BoardAttachmentService.requestUpload(viewer, input, NOW));

    expect([failure.code, allowance.mock.calls]).toEqual(['INVALID_INPUT', []]);
  });

  it('refuses a member past the day’s uploads: nothing is signed, and no agreement recorded', async () => {
    users.findUploadAgreementVersion.mockResolvedValueOnce(UPLOAD_AGREEMENT_VERSION - 1);
    allowance.mockResolvedValueOnce(false);

    const failure = await boardFailureOf(
      BoardAttachmentService.requestUpload(MEMBER, { ...audio, acceptAgreement: true }, NOW)
    );

    expect([failure, users.acceptUploadAgreement.mock.calls, presignUpload.mock.calls]).toEqual([
      {
        code: 'LIMIT_EXCEEDED',
        message: 'You have added a lot of files today. Try again tomorrow.',
      },
      [],
      [],
    ]);
  });
});
