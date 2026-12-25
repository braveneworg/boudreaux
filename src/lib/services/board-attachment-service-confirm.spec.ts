/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { BoardAttachmentRepository } from '@/lib/repositories/board-attachment-repository';
import { jobRunner } from '@/lib/services/job-runner/job-runner';
import { attachmentStore } from '@/lib/services/submission-attachment-store';
import type { BoardViewer } from '@/lib/types/domain/board';
import { loggers } from '@/lib/utils/logger';
import {
  BOARD_MEMBER_VIEWER,
  boardAttachmentRecord,
  boardFailureOf,
} from '@/test-utils/board-record-fixtures';

import { BoardAttachmentService } from './board-attachment-service';
import { boardReencodeJob } from './board-reencode-job';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/utils/logger', () => ({
  loggers: { board: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() } },
}));
vi.mock('@/lib/repositories/board-attachment-repository', () => ({
  BoardAttachmentRepository: {
    createDraft: vi.fn(),
    findDraftOf: vi.fn(async () => null),
    hasAttachmentMadeFrom: vi.fn(async () => false),
  },
}));
vi.mock('@/lib/repositories/user-repository', () => ({
  UserRepository: { findUploadAgreementVersion: vi.fn(), acceptUploadAgreement: vi.fn() },
}));
vi.mock('@/lib/services/attachment-reencode', () => ({ attachmentsAvailable: vi.fn(() => true) }));
// What the runner answers for a draft whose re-encode has never been started.
vi.mock('@/lib/services/job-runner/job-runner', () => ({
  jobRunner: {
    trigger: vi.fn(async () => ({ success: true, data: { status: 'pending', started: true } })),
  },
}));
vi.mock('@/lib/services/submission-attachment-store', () => ({
  attachmentStore: {
    presignUpload: vi.fn(async () => 'https://signed.example/put'),
    headUpload: vi.fn(),
    deletePrivate: vi.fn(async () => undefined),
  },
}));
vi.mock('./board-reencode-job', () => ({ boardReencodeJob: { kind: 'board-reencode' } }));

const USER_ID = 'a'.repeat(24);
const ATTACHMENT_ID = 'c'.repeat(24);
const NOW = new Date('2026-12-19T09:00:00.000Z');
const UPLOAD_KEY = `uploads/${USER_ID}/11111111-2222-3333`;
const MEGABYTE = 1024 * 1024;
const RIGHT_TO_LEFT_OVERRIDE = String.fromCodePoint(0x202e);

const MEMBER: BoardViewer = { ...BOARD_MEMBER_VIEWER, id: USER_ID, attaches: 'held' };
const confirmed = { uploadKey: UPLOAD_KEY, fileName: 'take.mp3' };

const repository = vi.mocked(BoardAttachmentRepository);
const store = vi.mocked(attachmentStore);
const logError = vi.mocked(loggers.board.error);

/** Stand in for the file the store holds under the confirmed key. */
const uploaded = (contentType = 'audio/mpeg', bytes = 2048): void => {
  store.headUpload.mockResolvedValueOnce({ contentType, bytes });
};

describe('BoardAttachmentService.confirmUpload', () => {
  it('makes the upload the member’s draft, as what the store holds says it is', async () => {
    uploaded('video/mp4; codecs=avc1', 4096);
    repository.createDraft.mockResolvedValueOnce({
      status: 'created',
      attachment: boardAttachmentRecord({ id: ATTACHMENT_ID }),
    });

    await expect(BoardAttachmentService.confirmUpload(MEMBER, confirmed, NOW)).resolves.toEqual({
      attachmentId: ATTACHMENT_ID,
      reencodeStarted: true,
    });
    expect(repository.createDraft.mock.calls).toEqual([
      [
        {
          authorId: USER_ID,
          kind: 'VIDEO',
          fileName: 'take.mp3',
          uploadKey: UPLOAD_KEY,
          uploadBytes: 4096,
          uploadType: 'video/mp4',
        },
        NOW,
      ],
    ]);
  });

  it('starts the draft’s re-encode', async () => {
    uploaded();
    repository.createDraft.mockResolvedValueOnce({
      status: 'created',
      attachment: boardAttachmentRecord({ id: ATTACHMENT_ID }),
    });

    await BoardAttachmentService.confirmUpload(MEMBER, confirmed, NOW);

    expect(vi.mocked(jobRunner.trigger).mock.calls).toEqual([[boardReencodeJob, ATTACHMENT_ID]]);
  });

  it('keeps a plain name: no path and no control characters', async () => {
    uploaded();
    repository.createDraft.mockResolvedValueOnce({
      status: 'created',
      attachment: boardAttachmentRecord(),
    });

    await BoardAttachmentService.confirmUpload(
      MEMBER,
      { ...confirmed, fileName: `../../etc/${RIGHT_TO_LEFT_OVERRIDE}take.mp3` },
      NOW
    );

    expect(repository.createDraft.mock.calls[0]?.[0].fileName).toBe('....etctake.mp3');
  });

  it('refuses an upload under someone else’s prefix, without looking at it', async () => {
    const theirs = { ...confirmed, uploadKey: `uploads/${'b'.repeat(24)}/11111111-2222-3333` };

    await expect(
      boardFailureOf(BoardAttachmentService.confirmUpload(MEMBER, theirs, NOW))
    ).resolves.toEqual({ code: 'INVALID_INPUT', message: 'That upload is not yours.' });
    expect(store.headUpload).not.toHaveBeenCalled();
  });

  it('refuses an upload that never arrived', async () => {
    store.headUpload.mockResolvedValueOnce(null);

    await expect(
      boardFailureOf(BoardAttachmentService.confirmUpload(MEMBER, confirmed, NOW))
    ).resolves.toEqual({
      code: 'INVALID_INPUT',
      message: 'That upload did not arrive. Try the file again.',
    });
  });

  it('refuses a member whose leave to attach was taken back while the file uploaded', async () => {
    const failure = await boardFailureOf(
      BoardAttachmentService.confirmUpload({ ...MEMBER, attaches: 'never' }, confirmed, NOW)
    );

    expect([failure.code, store.headUpload.mock.calls]).toEqual(['INVALID_INPUT', []]);
  });

  it.each([
    ['a picture', () => uploaded('image/png')],
    ['a file larger than was declared allows', () => uploaded('audio/mpeg', 50 * MEGABYTE + 1)],
    [
      'a second draft',
      () => {
        uploaded();
        repository.createDraft.mockResolvedValueOnce({ status: 'taken' });
        repository.findDraftOf.mockResolvedValueOnce(
          boardAttachmentRecord({ uploadKey: `uploads/${USER_ID}/another-upload` })
        );
      },
    ],
  ])('refuses %s and deletes the upload', async (_what, arrange) => {
    arrange();

    const failure = await boardFailureOf(
      BoardAttachmentService.confirmUpload(MEMBER, confirmed, NOW)
    );

    expect([failure.code, store.deletePrivate.mock.calls]).toEqual([
      'INVALID_INPUT',
      [[[UPLOAD_KEY]]],
    ]);
  });

  it('answers the draft that a second confirm of the same upload already made', async () => {
    uploaded();
    repository.createDraft.mockResolvedValueOnce({ status: 'taken' });
    repository.findDraftOf.mockResolvedValueOnce(
      boardAttachmentRecord({ id: ATTACHMENT_ID, uploadKey: UPLOAD_KEY })
    );

    await expect(BoardAttachmentService.confirmUpload(MEMBER, confirmed, NOW)).resolves.toEqual({
      attachmentId: ATTACHMENT_ID,
      reencodeStarted: false,
    });
  });

  it('keeps the upload its draft was made from, and starts no second re-encode, when confirmed twice', async () => {
    uploaded();
    repository.createDraft.mockResolvedValueOnce({ status: 'taken' });
    repository.findDraftOf.mockResolvedValueOnce(
      boardAttachmentRecord({ id: ATTACHMENT_ID, uploadKey: UPLOAD_KEY })
    );

    await BoardAttachmentService.confirmUpload(MEMBER, confirmed, NOW);

    expect([store.deletePrivate.mock.calls, vi.mocked(jobRunner.trigger).mock.calls]).toEqual([
      [],
      [],
    ]);
  });

  it('keeps the upload of a draft whose re-encode could not be started', async () => {
    uploaded();
    repository.createDraft.mockResolvedValueOnce({
      status: 'created',
      attachment: boardAttachmentRecord({ id: ATTACHMENT_ID, uploadKey: UPLOAD_KEY }),
    });
    vi.mocked(jobRunner.trigger).mockRejectedValueOnce(new Error('database down'));

    await expect(BoardAttachmentService.confirmUpload(MEMBER, confirmed, NOW)).rejects.toThrow(
      'database down'
    );
    expect(store.deletePrivate).not.toHaveBeenCalled();
  });

  it('keeps the upload an attachment was made from when a confirm of it fails', async () => {
    uploaded();
    repository.createDraft.mockRejectedValueOnce(new Error('database down'));
    repository.hasAttachmentMadeFrom.mockResolvedValueOnce(true);

    await expect(BoardAttachmentService.confirmUpload(MEMBER, confirmed, NOW)).rejects.toThrow(
      'database down'
    );
    expect([store.deletePrivate.mock.calls, logError.mock.calls]).toEqual([[], []]);
  });

  it('deletes the upload when a confirm fails and no attachment was made from it', async () => {
    uploaded();
    repository.createDraft.mockRejectedValueOnce(new Error('database down'));

    await expect(BoardAttachmentService.confirmUpload(MEMBER, confirmed, NOW)).rejects.toThrow(
      'database down'
    );
    expect(repository.hasAttachmentMadeFrom.mock.calls).toEqual([[UPLOAD_KEY]]);
    expect(store.deletePrivate.mock.calls).toEqual([[[UPLOAD_KEY]]]);
  });

  it('still refuses when the refused upload could not be deleted', async () => {
    uploaded('image/png');
    store.deletePrivate.mockRejectedValueOnce(new Error('S3 is down'));

    await expect(
      boardFailureOf(BoardAttachmentService.confirmUpload(MEMBER, confirmed, NOW))
    ).resolves.toMatchObject({ code: 'INVALID_INPUT' });
  });
});
