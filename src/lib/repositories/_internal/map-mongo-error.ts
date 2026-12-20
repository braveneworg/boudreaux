/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { DataError, type DataErrorCode } from '@/lib/types/domain/errors';

/**
 * MongoDB's codes for a failure the application tells apart. A write
 * conflict (112) is left out: like Prisma's, it comes through as `UNKNOWN`
 * once the transaction helper has run out of attempts.
 */
const SERVER_CODE = new Map<number, DataErrorCode>([
  [11000, 'DUPLICATE'], // a unique index already holds the value
  [50, 'TIMEOUT'], // the operation ran past its time limit
]);

/**
 * Mongoose's and the driver's errors, by name: a name is what survives when
 * two copies of a library are bundled, where `instanceof` does not
 * (`docs/lessons/prisma-mongo/a-data-error-is-told-by-its-name.md`).
 */
const ERROR_NAME = new Map<string, DataErrorCode>([
  ['DocumentNotFoundError', 'NOT_FOUND'],
  // A malformed id or value, as Prisma's P2023 is.
  ['CastError', 'VALIDATION'],
  ['MongoServerSelectionError', 'UNAVAILABLE'],
  ['MongoNetworkError', 'UNAVAILABLE'],
  ['MongoNotConnectedError', 'UNAVAILABLE'],
  ['MongoTopologyClosedError', 'UNAVAILABLE'],
  ['MongoNetworkTimeoutError', 'TIMEOUT'],
]);

/** How Mongoose words an operation that waited for a connection that never opened. */
const NEVER_CONNECTED = /buffering timed out/;

/** The index MongoDB's duplicate-key message names, without the value it repeats. */
const DUPLICATE_INDEX = /index: (\S+)/;

const numericCode = (error: Error): number | undefined => {
  const code: unknown = Reflect.get(error, 'code');
  return typeof code === 'number' ? code : undefined;
};

/** The errors a Mongoose validation failure holds, one per path. */
const innerErrors = (error: Error): unknown[] => {
  const errors: unknown = Reflect.get(error, 'errors');
  return typeof errors === 'object' && errors !== null ? Object.values(errors) : [];
};

const isCastError = (value: unknown): value is Error =>
  value instanceof Error && value.name === 'CastError';

/** The code an error is given, read off its name, its code or its words. */
const codeOf = (error: Error): DataErrorCode => {
  const byCode = SERVER_CODE.get(numericCode(error) ?? Number.NaN);
  if (byCode) return byCode;
  const byName = ERROR_NAME.get(error.name);
  if (byName) return byName;
  // A write with a malformed value fails as a whole, holding the cast error.
  if (error.name === 'ValidationError' && innerErrors(error).some(isCastError)) return 'VALIDATION';
  if (error.name === 'MongooseError' && NEVER_CONNECTED.test(error.message)) return 'UNAVAILABLE';
  return 'UNKNOWN';
};

/** The paths of a Mongoose validation failure, as Mongoose lists them. */
const failedPaths = (error: Error): string[] =>
  innerErrors(error).flatMap((inner) => {
    const path: unknown = inner instanceof Error ? Reflect.get(inner, 'path') : undefined;
    return typeof path === 'string' ? [path] : [];
  });

/**
 * The message a code is given. MongoDB's and Mongoose's own messages repeat
 * the value that failed, which may be an email or other personal data, so a
 * duplicate names only its index, and a malformed or invalid value only its
 * path.
 */
const messageOf = (error: Error, code: DataErrorCode): string => {
  if (code === 'DUPLICATE') {
    const index = DUPLICATE_INDEX.exec(error.message)?.[1];
    return index ? `Duplicate key on ${index}` : 'Duplicate key';
  }
  if (code === 'VALIDATION') {
    const cast = isCastError(error) ? error : innerErrors(error).find(isCastError);
    const path: unknown = cast ? Reflect.get(cast, 'path') : undefined;
    return typeof path === 'string' ? `Malformed value at ${path}` : 'Malformed value';
  }
  if (error.name === 'ValidationError') {
    const paths = failedPaths(error);
    return paths.length > 0 ? `Invalid value at ${paths.join(', ')}` : 'Invalid value';
  }
  return error.message;
};

/**
 * Translate anything a Mongoose or MongoDB driver call throws into a
 * {@link DataError} with the code Prisma's failure of the same kind gets
 * today, so the layers above the repositories see no change.
 */
export const toDataError = (error: unknown): DataError => {
  // Already translated: a repository's own failure raised inside a query.
  if (error instanceof DataError) return error;
  if (!(error instanceof Error))
    return new DataError('UNKNOWN', 'Unexpected database error', error);
  const code = codeOf(error);
  return new DataError(code, messageOf(error, code), error);
};

/** Run a query, throwing any failure as a {@link DataError}. */
export const runQuery = async <T>(query: () => Promise<T>): Promise<T> => {
  try {
    return await query();
  } catch (error) {
    throw toDataError(error);
  }
};
