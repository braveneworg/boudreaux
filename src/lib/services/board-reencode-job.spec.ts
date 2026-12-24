/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import {
  submissionReencodeDataSchema,
  submissionReencodeInputSchema,
} from '@fakefour/job-contract';

import { BoardAttachmentRepository } from '@/lib/repositories/board-attachment-repository';
import type { JobPayload } from '@/lib/services/job-runner/types';
import { attachmentStore } from '@/lib/services/submission-attachment-store';
import { boardAttachmentRecord } from '@/test-utils/board-record-fixtures';

import { boardReencodeJob } from './board-reencode-job';

import type { BoardReencodeJobTypes } from './board-reencode-job';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/utils/logger', () => ({
  loggers: { board: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() } },
}));
vi.mock('@/lib/repositories/board-attachment-repository', () => ({
  BoardAttachmentRepository: {
    findById: vi.fn(),
    // What becomes of a settled draft is in `board-reencode-job-settle.spec.ts`.
    // Here the settle step finds neither a draft nor a row marked discarded.
    findDraftById: vi.fn(async () => null),
    findDiscardedById: vi.fn(async () => null),
    markReencodePending: vi.fn(),
    beginReencodeRun: vi.fn(),
    setReencodeJobToken: vi.fn(),
    claimReencodeJobToken: vi.fn(),
    setReencodeProgress: vi.fn(),
    recordReencodeFailed: vi.fn(),
    recordReencoded: vi.fn(),
  },
}));
vi.mock('@/lib/services/submission-attachment-store', () => ({
  attachmentStore: { bucket: vi.fn(() => 'private-bucket'), deletePrivate: vi.fn() },
}));

const ATTACHMENT_ID = 'a'.repeat(24);
const AUTHOR_ID = 'b'.repeat(24);
const UPLOAD_KEY = `uploads/${AUTHOR_ID}/11111111-2222-3333`;
const COPY_PREFIX = `copies/${AUTHOR_ID}/${ATTACHMENT_ID}/`;
const NOW = new Date('2026-12-19T09:00:00.000Z');

const record = boardAttachmentRecord({
  id: ATTACHMENT_ID,
  authorId: AUTHOR_ID,
  uploadKey: UPLOAD_KEY,
});

const payload = (kind: 'AUDIO' | 'VIDEO'): JobPayload<BoardReencodeJobTypes> => ({
  task: 'submission-reencode',
  attachmentId: ATTACHMENT_ID,
  kind,
  bucket: 'private-bucket',
  uploadKey: UPLOAD_KEY,
  copyPrefix: COPY_PREFIX,
  callbackUrl: 'https://example.com/callback',
  jobToken: 'token',
  signingKey: 'f'.repeat(64),
});

const video = {
  kind: 'VIDEO' as const,
  copyKey: `${COPY_PREFIX}copy.mp4`,
  cardKey: `${COPY_PREFIX}card.webp`,
  posterKey: `${COPY_PREFIX}poster.jpg`,
  copyBytes: 4096,
  width: 1280,
  height: 720,
  durationSeconds: 12,
};

const repository = vi.mocked(BoardAttachmentRepository);

beforeEach(() => {
  vi.stubEnv('SUBMISSION_REENCODER_LAMBDA_NAME', 'fakefour-submission-reencoder');
});

afterEach(() => vi.unstubAllEnvs());

describe('boardReencodeJob', () => {
  it('is a kind of its own, so its callbacks are signed apart from a submission’s', () => {
    expect(boardReencodeJob.kind).toBe('board-reencode');
  });

  it('runs on the re-encode Lambda the submissions use', () => {
    expect(boardReencodeJob.functionName?.()).toBe('fakefour-submission-reencoder');
  });

  it('names no function when the Lambda is not configured', () => {
    vi.stubEnv('SUBMISSION_REENCODER_LAMBDA_NAME', '');

    expect(boardReencodeJob.functionName?.()).toBeUndefined();
  });

  it('answers on the attachment’s callback and progress routes', () => {
    expect([
      boardReencodeJob.callbackPath(ATTACHMENT_ID),
      boardReencodeJob.progress?.path(ATTACHMENT_ID),
    ]).toEqual([
      `/api/board/attachments/${ATTACHMENT_ID}/reencode/callback`,
      `/api/board/attachments/${ATTACHMENT_ID}/reencode/progress`,
    ]);
  });

  it('reads the lifecycle columns off the attachment', () => {
    const running = {
      ...record,
      reencodeStatus: 'processing',
      reencodeStartedAt: NOW,
      reencodeJobToken: 'token',
      reencodeProgress: { stage: 'encoding' },
    };

    expect(boardReencodeJob.state(running)).toEqual({
      status: 'processing',
      startedAt: NOW,
      error: null,
      jobToken: 'token',
      progress: { stage: 'encoding' },
    });
  });

  it('prepares a request the re-encode Lambda accepts: the upload, and a copy under its author', async () => {
    repository.findById.mockResolvedValueOnce({ ...record, kind: 'VIDEO' });

    const prepared = await boardReencodeJob.prepare(ATTACHMENT_ID, undefined);

    expect(prepared).toEqual({
      ok: true,
      request: {
        task: 'submission-reencode',
        attachmentId: ATTACHMENT_ID,
        kind: 'VIDEO',
        bucket: 'private-bucket',
        uploadKey: UPLOAD_KEY,
        copyPrefix: COPY_PREFIX,
      },
    });
    expect(submissionReencodeInputSchema.safeParse(prepared.ok && prepared.request).success).toBe(
      true
    );
  });

  it('prepares nothing for an attachment that is gone', async () => {
    repository.findById.mockResolvedValueOnce(null);

    await expect(boardReencodeJob.prepare(ATTACHMENT_ID, undefined)).resolves.toEqual({
      ok: false,
      error: 'Attachment not found.',
    });
  });

  it('hands a won claim the author, whose prefix the result is held to', () => {
    expect(boardReencodeJob.claimContext(record)).toEqual({ authorId: AUTHOR_ID });
  });

  it('stores what the re-encode wrote', async () => {
    await boardReencodeJob.persist(ATTACHMENT_ID, video, { authorId: AUTHOR_ID });

    expect(repository.recordReencoded.mock.calls).toEqual([[ATTACHMENT_ID, video]]);
  });

  it('refuses a result that names a file outside its attachment', async () => {
    const elsewhere = { ...video, posterKey: `copies/${AUTHOR_ID}/${'c'.repeat(24)}/poster.jpg` };

    await expect(
      boardReencodeJob.persist(ATTACHMENT_ID, elsewhere, { authorId: AUTHOR_ID })
    ).rejects.toThrow('The re-encode named a file outside its attachment.');
    expect(repository.recordReencoded).not.toHaveBeenCalled();
  });

  it('refuses a file that turned out to be a picture, and deletes what was written of it', async () => {
    const picture = {
      ...video,
      kind: 'IMAGE' as const,
      copyKey: `${COPY_PREFIX}copy.jpg`,
      posterKey: null,
    };

    await expect(
      boardReencodeJob.persist(ATTACHMENT_ID, picture, { authorId: AUTHOR_ID })
    ).rejects.toThrow('unsupported');
    expect(vi.mocked(attachmentStore.deletePrivate).mock.calls).toEqual([
      [[`${COPY_PREFIX}copy.jpg`, `${COPY_PREFIX}card.webp`]],
    ]);
    expect(repository.recordReencoded).not.toHaveBeenCalled();
  });

  it('still refuses the picture when its files could not be deleted', async () => {
    vi.mocked(attachmentStore.deletePrivate).mockRejectedValueOnce(new Error('S3 is down'));

    await expect(
      boardReencodeJob.persist(ATTACHMENT_ID, { ...video, kind: 'IMAGE' }, { authorId: AUTHOR_ID })
    ).rejects.toThrow('unsupported');
  });

  it('records a failure with the reason the re-encode gave', async () => {
    await boardReencodeJob.recordFailed(ATTACHMENT_ID, 'too-long');

    expect(repository.recordReencodeFailed.mock.calls).toEqual([[ATTACHMENT_ID, 'too-long']]);
    expect(repository.findDiscardedById.mock.calls).toEqual([[ATTACHMENT_ID]]);
  });

  it('writes nothing more on success: persisting already marked it succeeded', async () => {
    await boardReencodeJob.recordSucceeded(ATTACHMENT_ID, undefined);

    expect(repository.recordReencoded).not.toHaveBeenCalled();
    expect(repository.findDiscardedById.mock.calls).toEqual([[ATTACHMENT_ID]]);
  });

  it.each(['AUDIO', 'VIDEO'] as const)(
    'fakes a %s result the callback’s schema accepts, of the kind it was asked for',
    (kind) => {
      const result = boardReencodeJob.fake.result(payload(kind));

      expect(result.ok && submissionReencodeDataSchema.parse(result.data).kind).toBe(kind);
    }
  );

  it('fakes a video with a poster, and audio without', () => {
    const [audio, film] = (['AUDIO', 'VIDEO'] as const).map((kind) =>
      boardReencodeJob.fake.result(payload(kind))
    );

    expect([audio?.ok && audio.data.posterKey, film?.ok && film.data.posterKey]).toEqual([
      null,
      `${COPY_PREFIX}poster.jpg`,
    ]);
  });

  it('fakes a checkpoint the progress schema stores', () => {
    const checkpoint = boardReencodeJob.fake.checkpoint?.(payload('VIDEO'));

    expect(
      boardReencodeJob.progress?.schema.safeParse({ ...checkpoint, at: NOW.toISOString() }).success
    ).toBe(true);
  });
});
