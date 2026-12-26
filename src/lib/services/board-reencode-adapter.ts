/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import 'server-only';

import { attachmentCopyPrefix, SUBMISSION_REENCODE_TASK } from '@fakefour/job-contract';

import { attachmentFileKeys } from '@/lib/community/attachment-state';
import { getSubmissionReencoderLambdaName } from '@/lib/config/runtime-config';
import { FAKE_REENCODE_DELAY_MS, fakeReencodeData } from '@/lib/services/attachment-reencode';
import type { ReencodeRequest } from '@/lib/services/attachment-reencode';
import type { JobAdapter, JobTypes } from '@/lib/services/job-runner/types';
import { attachmentStore } from '@/lib/services/submission-attachment-store';
import type {
  AttachmentProgress,
  BoardAttachmentRecord,
} from '@/lib/types/domain/board-attachment';
import type { BoardReencodeWrites } from '@/lib/types/domain/board-reencode';
import { attachmentProgressSchema } from '@/lib/validation/board-attachment-schema';

import { boardAttachmentCleanup } from './board-attachment-cleanup';

import type {
  SubmissionReencodeData,
  SubmissionReencodeProgressPost,
} from '@fakefour/job-contract';

/** The failure an author reads as "We can't use this kind of file." */
const UNSUPPORTED = 'unsupported';

/** What the job reads of the row whose file it copies. */
export type BoardReencodeRow = Pick<
  BoardAttachmentRecord,
  | 'id'
  | 'authorId'
  | 'uploadKey'
  | 'reencodeStatus'
  | 'reencodeStartedAt'
  | 'reencodeError'
  | 'reencodeJobToken'
  | 'reencodeProgress'
>;

/** A board re-encode job's types (see the job runner). */
export interface BoardReencodeTypes<Record extends BoardReencodeRow> extends JobTypes {
  record: Record;
  /** A run takes nothing from its trigger: it reads the row. */
  input: undefined;
  request: ReencodeRequest;
  data: SubmissionReencodeData;
  claim: { authorId: string };
  persisted: void;
  checkpoint: Omit<SubmissionReencodeProgressPost, 'jobToken'>;
  progress: AttachmentProgress;
}

/** Where the rows of one job are kept: the job's writes, and the read of a row. */
interface BoardReencodeRepository<
  Record extends BoardReencodeRow,
  Written extends object,
> extends BoardReencodeWrites<Written> {
  findById: (id: string) => Promise<Record | null>;
}

/** What tells one board re-encode job from the other. */
interface BoardReencodeSource<Record extends BoardReencodeRow, Written extends object> {
  /** A kind of its own, so a callback signed for one job is never accepted for the other. */
  kind: JobAdapter<BoardReencodeTypes<Record>>['kind'];
  /** What a row is called in a failure: "Attachment", "Picture". */
  noun: string;
  /** The address the row's callback and progress routes sit under. */
  path: (id: string) => string;
  repository: BoardReencodeRepository<Record, Written>;
  /** What the Lambda is told the upload is. */
  kindOf: (record: Record) => ReencodeRequest['kind'];
  /**
   * What the row stores of an ok result, or `null` for one of a kind it
   * cannot hold: what a file turned out to be decides, not its name.
   */
  writtenOf: (data: SubmissionReencodeData) => Written | null;
  /** What becomes of the row once its outcome is recorded, ready or failed. */
  settle: (id: string) => Promise<void>;
}

/** Delete what a refused result wrote. It must never hide the refusal it follows. */
const discard = (keys: string[]): Promise<void> =>
  boardAttachmentCleanup(() => attachmentStore.deletePrivate(keys), 'deleting a refused copy');

/** What the job says of each failure, for a row called `noun`. */
const copyFor = (noun: string): JobAdapter<JobTypes>['copy'] => ({
  notFound: `${noun} not found.`,
  noCallbackUrl: 'The re-encode callback URL is not configured',
  notConfigured: 'Re-encoding is not configured (SUBMISSION_REENCODER_LAMBDA_NAME unset)',
  unreachable: 'Failed to reach the re-encoder',
  runFailed: 'The re-encode failed unexpectedly.',
  persistFailed: 'Storing the re-encoded copy failed.',
});

/** The row's lifecycle columns, as the job runner reads them. */
const runStateOf = ({
  reencodeStatus,
  reencodeStartedAt,
  reencodeError,
  reencodeJobToken,
  reencodeProgress,
}: BoardReencodeRow): ReturnType<JobAdapter<BoardReencodeTypes<BoardReencodeRow>>['state']> => ({
  status: reencodeStatus,
  startedAt: reencodeStartedAt,
  error: reencodeError,
  jobToken: reencodeJobToken,
  progress: reencodeProgress,
});

/**
 * The re-encode of a file a member uploaded for a board message, as the job
 * runner sees it (ADR-0034, ADR-0039): the row's `reencode*` lifecycle
 * columns, its callback and progress routes, and what an ok result stores.
 * It runs on the one re-encode Lambda. Its copy goes under the author: the
 * row has no message yet.
 */
export const boardReencodeAdapter = <Record extends BoardReencodeRow, Written extends object>({
  kind,
  noun,
  path,
  repository,
  kindOf,
  writtenOf,
  settle,
}: BoardReencodeSource<Record, Written>): JobAdapter<BoardReencodeTypes<Record>> => ({
  kind,
  copy: copyFor(noun),
  functionName: getSubmissionReencoderLambdaName,
  callbackPath: (id) => `${path(id)}/reencode/callback`,
  progress: {
    path: (id) => `${path(id)}/reencode/progress`,
    schema: attachmentProgressSchema,
    write: (id, progress) => repository.setReencodeProgress(id, progress),
  },
  fake: {
    delayMs: FAKE_REENCODE_DELAY_MS,
    checkpoint: () => ({ stage: 'encoding', percent: 50 }),
    result: (payload) => ({ ok: true, data: fakeReencodeData(payload) }),
  },

  read: (id) => repository.findById(id),
  state: runStateOf,
  claimContext: ({ authorId }) => ({ authorId }),

  markPending: (id, startedAt) => repository.markReencodePending(id, startedAt),
  begin: (id, now) => repository.beginReencodeRun(id, now),
  setToken: (id, token) => repository.setReencodeJobToken(id, token),
  claimToken: (id, token) => repository.claimReencodeJobToken(id, token),
  recordFailed: async (id, error) => {
    await repository.recordReencodeFailed(id, error);
    await settle(id);
  },
  // `persist` already wrote the files and the succeeded state in one write.
  recordSucceeded: (id) => settle(id),

  prepare: async (id) => {
    const record = await repository.findById(id);
    if (!record) {
      return { ok: false, error: `${noun} not found.` };
    }

    return {
      ok: true,
      request: {
        task: SUBMISSION_REENCODE_TASK,
        attachmentId: id,
        kind: kindOf(record),
        bucket: attachmentStore.bucket(),
        uploadKey: record.uploadKey,
        copyPrefix: attachmentCopyPrefix(record.authorId, id),
      },
    };
  },
  /**
   * Store an ok result. The callback's schema holds each key to the shape
   * the re-encode writes; this holds them to this row's own prefix, so a
   * result can never point a row at another one's files.
   */
  persist: async (id, data, { authorId }) => {
    const prefix = attachmentCopyPrefix(authorId, id);
    const keys = attachmentFileKeys(data);
    if (keys.some((key) => !key.startsWith(prefix))) {
      throw new Error('The re-encode named a file outside its attachment.');
    }

    const written = writtenOf(data);
    if (written === null) {
      await discard(keys);
      throw new Error(UNSUPPORTED);
    }

    await repository.recordReencoded(id, written);
  },
});
