/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The writes of the re-encode job of a row a member uploaded for a board
 * message (ADR-0034, ADR-0039), as its repository offers them to the job's
 * adapter.
 */
export interface BoardReencodeWrites<Written extends object> {
  /**
   * Mark the re-encode `pending`, recording its start in the same write: the
   * stale window reads an in-flight job with no start as abandoned.
   */
  markReencodePending: (id: string, startedAt: Date) => Promise<void>;
  /**
   * Begin a re-encode run with one conditional write (`mayBeginRunFilter`, the
   * runner gate as a filter). Returns true iff this caller began it.
   */
  beginReencodeRun: (id: string, now: Date) => Promise<boolean>;
  /** Set, or clear with `null`, the per-job callback token. */
  setReencodeJobToken: (id: string, token: string | null) => Promise<void>;
  /**
   * Claim the job iff the stored token matches and the job is still
   * processing, clearing the single-use token so only one callback wins.
   */
  claimReencodeJobToken: (id: string, token: string) => Promise<boolean>;
  /** Store the latest progress checkpoint, validated upstream. */
  setReencodeProgress: (id: string, progress: unknown) => Promise<void>;
  /** Mark the re-encode failed with the reason it gave. */
  recordReencodeFailed: (id: string, error: string) => Promise<void>;
  /** Store what a re-encode wrote and mark it succeeded, in one write. */
  recordReencoded: (id: string, written: Written) => Promise<void>;
}
