/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type {
  BoardAttachmentRecord,
  ReencodedBoardAttachmentData,
} from '@/lib/types/domain/board-attachment';

import { mayBeginRunFilter } from './async-job-filter';
import { jobWrites } from './job-writes';

/** The fields the job writes; the progress is any JSON its writer validated. */
type JobFields = Partial<Omit<BoardAttachmentRecord, 'reencodeProgress'>> & {
  reencodeProgress?: unknown;
};

const { setOnRecord, setIfMatched } = jobWrites<JobFields>('boardAttachment');

/**
 * An attachment's re-encode job as the attachment repository exposes it: the
 * status, progress and token writes, and the one-winner begin and claim (see
 * the job runner). Each write to an attachment that is not stored fails with
 * NOT_FOUND; the begin and the claim answer false.
 */
export const boardAttachmentJob = {
  /**
   * Mark the re-encode `pending`, recording its start in the same write: the
   * stale window reads an in-flight job with no start as abandoned.
   */
  markReencodePending: async (id: string, startedAt: Date): Promise<void> =>
    setOnRecord(id, {
      reencodeStatus: 'pending',
      reencodeStartedAt: startedAt,
      reencodeError: null,
      reencodeProgress: null,
    }),

  /**
   * Begin a re-encode run with one conditional write (`mayBeginRunFilter`, the
   * runner gate as a filter). Returns true iff this caller began it.
   */
  beginReencodeRun: async (id: string, now: Date): Promise<boolean> =>
    setIfMatched(
      { _id: id, ...mayBeginRunFilter('reencodeStatus', 'reencodeStartedAt', now) },
      { reencodeStatus: 'processing', reencodeStartedAt: now, reencodeError: null }
    ),

  /** Set, or clear with `null`, the per-job callback token. */
  setReencodeJobToken: async (id: string, token: string | null): Promise<void> =>
    setOnRecord(id, { reencodeJobToken: token }),

  /**
   * Claim the job iff the stored token matches and the job is still
   * processing, clearing the single-use token so only one callback wins.
   */
  claimReencodeJobToken: async (id: string, token: string): Promise<boolean> =>
    setIfMatched(
      { _id: id, reencodeJobToken: token, reencodeStatus: 'processing' },
      { reencodeJobToken: null }
    ),

  /** Store the latest progress checkpoint, validated upstream. */
  setReencodeProgress: async (id: string, progress: unknown): Promise<void> =>
    setOnRecord(id, { reencodeProgress: progress }),

  /** Mark the re-encode failed with the reason it gave. */
  recordReencodeFailed: async (id: string, error: string): Promise<void> =>
    setOnRecord(id, { reencodeStatus: 'failed', reencodeError: error }),

  /** Store what a re-encode wrote and mark it succeeded, in one write. */
  recordReencoded: async (id: string, data: ReencodedBoardAttachmentData): Promise<void> =>
    setOnRecord(id, { ...data, reencodeStatus: 'succeeded', reencodeError: null }),
};
