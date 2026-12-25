/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import 'server-only';

import { attachmentCopyPrefix, SUBMISSION_REENCODE_TASK } from '@fakefour/job-contract';

import { attachmentFileKeys } from '@/lib/community/attachment-state';
import { getSubmissionReencoderLambdaName } from '@/lib/config/runtime-config';
import { BoardAttachmentRepository } from '@/lib/repositories/board-attachment-repository';
import { FAKE_REENCODE_DELAY_MS, fakeReencodeData } from '@/lib/services/attachment-reencode';
import type { ReencodeRequest } from '@/lib/services/attachment-reencode';
import type { JobAdapter, JobTypes } from '@/lib/services/job-runner/types';
import { attachmentStore } from '@/lib/services/submission-attachment-store';
import type {
  BoardAttachmentRecord,
  AttachmentProgress,
} from '@/lib/types/domain/board-attachment';
import { attachmentProgressSchema } from '@/lib/validation/board-attachment-schema';

import { boardAttachmentCleanup } from './board-attachment-cleanup';
import { settleBoardDraft } from './board-attachment-draft';

import type {
  SubmissionReencodeData,
  SubmissionReencodeProgressPost,
} from '@fakefour/job-contract';

const ATTACHMENT_NOT_FOUND_MESSAGE = 'Attachment not found.';

/** The failure an author reads as "We can't use this kind of file." */
const UNSUPPORTED = 'unsupported';

/** The board re-encode job's types (see the job runner). */
export interface BoardReencodeJobTypes extends JobTypes {
  record: BoardAttachmentRecord;
  /** A run takes nothing from its trigger: it reads the attachment. */
  input: undefined;
  request: ReencodeRequest;
  data: SubmissionReencodeData;
  claim: { authorId: string };
  persisted: void;
  checkpoint: Omit<SubmissionReencodeProgressPost, 'jobToken'>;
  progress: AttachmentProgress;
}

/**
 * The request the Lambda is sent. Its copy goes under the author, where a
 * submission's goes under the submission: a draft has no message yet.
 */
const prepareReencode = async (
  attachmentId: string
): Promise<{ ok: true; request: ReencodeRequest } | { ok: false; error: string }> => {
  const attachment = await BoardAttachmentRepository.findById(attachmentId);
  if (!attachment) {
    return { ok: false, error: ATTACHMENT_NOT_FOUND_MESSAGE };
  }

  const { authorId, kind, uploadKey } = attachment;

  return {
    ok: true,
    request: {
      task: SUBMISSION_REENCODE_TASK,
      attachmentId,
      kind,
      bucket: attachmentStore.bucket(),
      uploadKey,
      copyPrefix: attachmentCopyPrefix(authorId, attachmentId),
    },
  };
};

/** Delete what a refused result wrote. It must never hide the refusal it follows. */
const discard = (keys: string[]): Promise<void> =>
  boardAttachmentCleanup(() => attachmentStore.deletePrivate(keys), 'deleting a refused copy');

/**
 * Store an ok result. The callback's schema holds each key to the shape the
 * re-encode writes; this holds them to this attachment's own prefix, so a
 * result can never point an attachment at another one's files. A message
 * carries video or audio, so a file that turned out to be a picture fails.
 */
const persistReencode = async (
  attachmentId: string,
  data: SubmissionReencodeData,
  { authorId }: { authorId: string }
): Promise<void> => {
  const prefix = attachmentCopyPrefix(authorId, attachmentId);
  const keys = attachmentFileKeys(data);
  if (keys.some((key) => !key.startsWith(prefix))) {
    throw new Error('The re-encode named a file outside its attachment.');
  }

  const { kind, ...written } = data;
  if (kind === 'IMAGE') {
    await discard(keys);
    throw new Error(UNSUPPORTED);
  }

  await BoardAttachmentRepository.recordReencoded(attachmentId, { kind, ...written });
};

/**
 * The re-encode of a message's attachment, as the job runner sees it
 * (ADR-0034): the attachment's `reencode*` lifecycle columns, its callback
 * and progress routes, and what an ok result stores. It runs on the Lambda
 * the submissions' attachments use, under a kind of its own, so a callback
 * signed for one is never accepted for the other.
 *
 * It is the draft module's adapter at the job runner's seam: where an
 * outcome is written, the module decides what becomes of the draft
 * (`settleBoardDraft`), so neither one whose holder can no longer attach
 * nor one its member removed meanwhile outlives its re-encode.
 */
export const boardReencodeJob: JobAdapter<BoardReencodeJobTypes> = {
  kind: 'board-reencode',
  copy: {
    notFound: ATTACHMENT_NOT_FOUND_MESSAGE,
    noCallbackUrl: 'The re-encode callback URL is not configured',
    notConfigured: 'Re-encoding is not configured (SUBMISSION_REENCODER_LAMBDA_NAME unset)',
    unreachable: 'Failed to reach the re-encoder',
    runFailed: 'The re-encode failed unexpectedly.',
    persistFailed: 'Storing the re-encoded copy failed.',
  },
  functionName: getSubmissionReencoderLambdaName,
  callbackPath: (attachmentId) => `/api/board/attachments/${attachmentId}/reencode/callback`,
  progress: {
    path: (attachmentId) => `/api/board/attachments/${attachmentId}/reencode/progress`,
    schema: attachmentProgressSchema,
    write: (attachmentId, progress) =>
      BoardAttachmentRepository.setReencodeProgress(attachmentId, progress),
  },
  fake: {
    delayMs: FAKE_REENCODE_DELAY_MS,
    checkpoint: () => ({ stage: 'encoding', percent: 50 }),
    result: (payload) => ({ ok: true, data: fakeReencodeData(payload) }),
  },

  read: (attachmentId) => BoardAttachmentRepository.findById(attachmentId),
  state: ({
    reencodeStatus,
    reencodeStartedAt,
    reencodeError,
    reencodeJobToken,
    reencodeProgress,
  }) => ({
    status: reencodeStatus,
    startedAt: reencodeStartedAt,
    error: reencodeError,
    jobToken: reencodeJobToken,
    progress: reencodeProgress,
  }),
  claimContext: ({ authorId }) => ({ authorId }),

  markPending: (attachmentId, startedAt) =>
    BoardAttachmentRepository.markReencodePending(attachmentId, startedAt),
  begin: (attachmentId, now) => BoardAttachmentRepository.beginReencodeRun(attachmentId, now),
  setToken: (attachmentId, token) =>
    BoardAttachmentRepository.setReencodeJobToken(attachmentId, token),
  claimToken: (attachmentId, token) =>
    BoardAttachmentRepository.claimReencodeJobToken(attachmentId, token),
  recordFailed: async (attachmentId, error) => {
    await BoardAttachmentRepository.recordReencodeFailed(attachmentId, error);
    await settleBoardDraft(attachmentId);
  },
  // `persist` already wrote the files and the succeeded state in one write.
  recordSucceeded: (attachmentId) => settleBoardDraft(attachmentId),

  prepare: (attachmentId) => prepareReencode(attachmentId),
  persist: persistReencode,
};
