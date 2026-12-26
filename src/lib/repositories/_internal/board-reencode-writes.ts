/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type {
  BoardAttachmentRecord,
  ReencodedBoardAttachmentData,
} from '@/lib/types/domain/board-attachment';
import type { ReencodedBoardPictureData } from '@/lib/types/domain/board-picture';
import type { BoardReencodeWrites } from '@/lib/types/domain/board-reencode';

import { mayBeginRunFilter } from './async-job-filter';
import { jobWrites } from './job-writes';

/** The columns of a re-encode job; the progress is any JSON its writer validated. */
type LifecycleFields = Partial<
  Pick<
    BoardAttachmentRecord,
    'reencodeStatus' | 'reencodeError' | 'reencodeStartedAt' | 'reencodeJobToken'
  >
> & { reencodeProgress?: unknown };

/**
 * The re-encode job of a row a member uploaded for a board message, as its
 * repository exposes it: the status, progress and token writes, and the
 * one-winner begin and claim (see the job runner). Each write to a row that
 * is not stored fails with NOT_FOUND; the begin and the claim answer false.
 */
const boardReencodeWrites = <Written extends object>(
  model: 'boardAttachment' | 'boardPicture'
): BoardReencodeWrites<Written> => {
  const { setOnRecord, setIfMatched } = jobWrites<LifecycleFields | (LifecycleFields & Written)>(
    model
  );

  return {
    markReencodePending: (id, startedAt) =>
      setOnRecord(id, {
        reencodeStatus: 'pending',
        reencodeStartedAt: startedAt,
        reencodeError: null,
        reencodeProgress: null,
      }),
    beginReencodeRun: (id, now) =>
      setIfMatched(
        { _id: id, ...mayBeginRunFilter('reencodeStatus', 'reencodeStartedAt', now) },
        { reencodeStatus: 'processing', reencodeStartedAt: now, reencodeError: null }
      ),
    setReencodeJobToken: (id, token) => setOnRecord(id, { reencodeJobToken: token }),
    claimReencodeJobToken: (id, token) =>
      setIfMatched(
        { _id: id, reencodeJobToken: token, reencodeStatus: 'processing' },
        { reencodeJobToken: null }
      ),
    setReencodeProgress: (id, progress) => setOnRecord(id, { reencodeProgress: progress }),
    recordReencodeFailed: (id, error) =>
      setOnRecord(id, { reencodeStatus: 'failed', reencodeError: error }),
    recordReencoded: (id, written) =>
      setOnRecord(id, { ...written, reencodeStatus: 'succeeded', reencodeError: null }),
  };
};

/** The re-encode of a video or audio attachment (ADR-0034). */
export const boardAttachmentJob =
  boardReencodeWrites<ReencodedBoardAttachmentData>('boardAttachment');

/** The re-encode of a picture (ADR-0039). */
export const boardPictureJob = boardReencodeWrites<ReencodedBoardPictureData>('boardPicture');
