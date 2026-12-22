/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Vendor-neutral data-access error model.
 *
 * The repository layer is the only place that touches the database; it
 * translates what Mongoose and the MongoDB driver throw into a
 * {@link DataError} carrying a stable {@link DataErrorCode}
 * (`repositories/_internal/map-mongo-error.ts`). Services catch `DataError` and
 * map the code to a user-facing message — they never see a database library's
 * own error. Services also raise `DataError`s of their own for business-rule failures
 * (`INVALID_INPUT`, `LIMIT_EXCEEDED`, ownership `NOT_FOUND`), sharing the same
 * vendor-neutral taxonomy.
 *
 * This module imports no database library, so every layer above the repository
 * can depend on it.
 */
export type DataErrorCode =
  | 'DUPLICATE'
  | 'INVALID_INPUT'
  | 'LIMIT_EXCEEDED'
  | 'NOT_FOUND'
  | 'UNAVAILABLE'
  | 'VALIDATION'
  | 'TIMEOUT'
  | 'UNKNOWN';

/** A data-access failure with a stable, vendor-neutral {@link DataErrorCode}. */
export class DataError extends Error {
  constructor(
    public readonly code: DataErrorCode,
    message: string,
    public readonly cause?: unknown
  ) {
    super(message);
    this.name = 'DataError';
  }
}

/**
 * Whether a thrown value is a {@link DataError} with this code, told by its
 * name and code and not by `instanceof`.
 *
 * A caught data error is not always an instance of the class the catching
 * module holds. The dev server compiles a copy of this module into each
 * route, so an error raised in one copy, by something that is built once and
 * shared, is a `DataError` in every field to another and still fails
 * `instanceof`
 * (`docs/lessons/mongo/a-data-error-is-told-by-its-name.md`). A catch
 * that decides something on a code, such as "a duplicate is not a failure",
 * asks here.
 */
export const isDataErrorWithCode = (error: unknown, code: DataErrorCode): boolean =>
  error instanceof Error && error.name === 'DataError' && 'code' in error && error.code === code;

/**
 * A write refused because an admin's decisions do not cover the credits
 * awaiting confirmation (ADR-0015). Raised inside the write's transaction, so
 * nothing it would have written is kept. Its message names the artists that
 * need a decision and is shown as written, unlike a database's own
 * `VALIDATION` message.
 */
export class CreditDecisionError extends DataError {
  constructor(message: string) {
    super('VALIDATION', message);
    this.name = 'CreditDecisionError';
  }
}
